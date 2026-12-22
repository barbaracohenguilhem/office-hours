import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';

const studioMain=readFileSync(new URL('../src/studio-main.ts',import.meta.url),'utf8');
const studioCss=readFileSync(new URL('../src/studio.css',import.meta.url),'utf8');
const studioLivingCss=readFileSync(new URL('../src/studio-living.css',import.meta.url),'utf8');
const gameChromeCss=readFileSync(new URL('../src/game-chrome.css',import.meta.url),'utf8');

test('showIntro places secondary actions in a two-column .studio-intro-actions row',()=>{
 const introStart=studioMain.indexOf('function showIntro()');
 const introEnd=studioMain.indexOf('function beginNewStudio',introStart);
 assert.ok(introStart!==-1&&introEnd>introStart);
 const introBody=studioMain.slice(introStart,introEnd);
 assert.match(introBody,/id="begin-studio"/);
 assert.match(introBody,/<div class="studio-intro-actions"><button class="studio-secondary" id="intro-saves">[^<]+<\/button><button class="studio-secondary" id="intro-modes">[^<]+<\/button><\/div>/);
 assert.match(studioCss,/\.studio-intro-actions\{[^}]*display:grid[^}]*grid-template-columns:repeat\(2,minmax\(0,1fr\)\)/);
 assert.match(studioCss,/\.studio-intro-actions>button\{[^}]*min-width:0/);
});

test('Studio mobile HUD stylesheets unify on the 700px/701px breakpoint',()=>{
 assert.doesNotMatch(studioCss,/max-width:\s*650px|min-width:\s*651px/);
 assert.doesNotMatch(studioLivingCss,/max-width:\s*650px|min-width:\s*651px/);
 assert.match(studioCss,/@media\(max-width:700px\)\{[^\n]*\.studio-day\{position:absolute;/);
 assert.match(studioCss,/@media\(max-height:600px\) and \(min-width:701px\)/);
 assert.match(studioLivingCss,/@media\(max-width:1100px\) and \(min-width:701px\)/);
 assert.match(studioLivingCss,/@media\(max-width:700px\)/);
});

test('mobile .studio-story-invitation clears top and .studio-alert has one mobile top offset',()=>{
 assert.match(gameChromeCss,/body \.studio-story-invitation\{[^}]*top:auto;[^}]*bottom:110px/);
 const livingMobile=studioLivingCss.slice(studioLivingCss.indexOf('@media(max-width:700px)'));
 assert.doesNotMatch(livingMobile,/\.studio-story-invitation\{[^}]*top:/);
 assert.doesNotMatch(studioCss,/\.studio-alert\{top:280px\}/);
 assert.match(gameChromeCss,/body \.studio-alert\{top:220px;/);
});
