import { exportGame, lastSaved, parseGame, type SaveVault } from './save-vault';
import './save-ui.css';

const esc = (v: unknown) =>
  String(v ?? '').replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!,
  );
/** Validates and previews first; only an explicit second click can replace local progress. */
export function mountSaveUI(
  host: HTMLElement,
  vault: SaveVault,
  current: () => string | null,
  normalize: (value: unknown) => string,
  onRestore: (raw: string) => void,
): () => void {
  let disposed = false,
    url: string | null = null,
    pending: string | null = null;
  host.classList.add('save-manager');
  host.innerHTML = `<p class="save-status" role="status">${esc(lastSaved(vault.info()))}</p><p>Your story stays in this browser. Download an export to keep it outside this device; browser backups are not cloud storage.</p>${vault.hasPrimary() && !vault.read() ? '<p class="save-warning">The current save could not be read. Do not start over before checking the backups below.</p>' : ''}<section><h3>Take your story with you</h3><button type="button" id="save-export">Prepare export</button><a id="save-download" hidden>Download save file</a><details><summary>Copy or paste save JSON</summary><label for="save-transfer">Save JSON</label><textarea id="save-transfer" spellcheck="false" rows="6" placeholder="Paste an exported save here"></textarea></details></section><section><h3>Bring a story back</h3><label for="save-file">Choose a JSON save file</label><input id="save-file" type="file" accept=".json,application/json"><button type="button" id="save-import">Review pasted JSON</button><p id="save-message" role="status" aria-live="polite"></p><div id="save-preview" hidden><p></p><button type="button" id="save-confirm">Replace current story</button><button type="button" id="save-cancel">Keep current story</button></div></section><section><h3>Recover an earlier save</h3><p>Up to three spaced checkpoints, plus protected copies before import or recovery. Restoring rolls back later choices.</p><div id="save-backups"></div></section>`;
  const $ = <T extends HTMLElement = HTMLElement>(q: string) => host.querySelector<T>(q)!;
  const message = (text: string) => {
    $('#save-message').textContent = text;
  };
  const review = (raw: string) => {
    pending = null;
    $('#save-preview').hidden = true;
    try {
      const value = parseGame(raw, vault.mode);
      const normalized = normalize(value);
      parseGame(normalized, vault.mode);
      pending = normalized;
      $('#save-preview p').textContent =
        `${String(value.name)} · Day ${value.day} · ${value.phase}. Replacing this mode’s story will first protect your current readable save. The other mode is untouched.`;
      $('#save-preview').hidden = false;
      message('Review this story before replacing anything.');
      $('#save-confirm').focus();
    } catch (error) {
      message(error instanceof Error ? error.message : 'This save could not be read.');
    }
  };
  const copies = vault.backups();
  $('#save-backups').innerHTML = copies.length
    ? copies
        .map((c, i) => {
          const value = parseGame(c.raw, vault.mode);
          return `<button type="button" data-backup="${i}">Review backup: ${esc(value.name)} · Day ${value.day} · ${esc(new Date(c.at).toLocaleString())}</button>`;
        })
        .join('')
    : '<p>No recovery copy yet. One is made as your story changes; keep an export too.</p>';
  host.querySelectorAll<HTMLButtonElement>('[data-backup]').forEach((b) => {
    b.onclick = () => review(copies[Number(b.dataset.backup)].raw);
  });
  $('#save-export').onclick = () => {
    try {
      const raw = current() ?? vault.read();
      if (!raw) throw new Error('There is no readable story to export. Review a backup instead.');
      const data = exportGame(raw, vault.mode);
      if (url) URL.revokeObjectURL(url);
      url = URL.createObjectURL(new Blob([data], { type: 'application/json' }));
      const link = $<HTMLAnchorElement>('#save-download');
      link.href = url;
      link.download = `office-hours-${vault.mode}-day-${parseGame(raw, vault.mode).day}.json`;
      link.hidden = false;
      $<HTMLTextAreaElement>('#save-transfer').value = data;
      message('Export prepared. Download it or copy the JSON. Your local story has not changed.');
      link.focus();
    } catch (error) {
      message(error instanceof Error ? error.message : 'Could not prepare export.');
    }
  };
  $('#save-import').onclick = () => review($<HTMLTextAreaElement>('#save-transfer').value);
  $<HTMLInputElement>('#save-file').onchange = async (e) => {
    const file = (e.target as HTMLInputElement).files?.[0];
    if (!file) return;
    if (file.size > 1_000_000) {
      message('This file is larger than 1 MB.');
      return;
    }
    try {
      const raw = await file.text();
      if (!disposed) review(raw);
    } catch {
      if (!disposed) message('The file could not be read. Your story has not changed.');
    }
  };
  $('#save-cancel').onclick = () => {
    pending = null;
    $('#save-preview').hidden = true;
    message('Kept your current story.');
  };
  $('#save-confirm').onclick = () => {
    if (!pending) return;
    // Snapshot the latest in-memory story before replacing; validation above never writes.
    const live = current();
    if (live) {
      const safety = vault.write(live, { checkpoint: true });
      if (!safety.ok) {
        message('Could not save your current story. Export it before replacing it.');
        return;
      }
    }
    const result = vault.write(pending, { protect: true });
    if (!result.ok) {
      message(result.error ?? 'Could not restore. Your current story is still in use.');
      return;
    }
    const raw = pending;
    pending = null;
    onRestore(raw);
  };
  return () => {
    disposed = true;
    if (url) URL.revokeObjectURL(url);
  };
}
