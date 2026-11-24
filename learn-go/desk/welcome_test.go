package desk

import "testing"

func TestWelcome(t *testing.T) {
	got := Welcome("Barbara")
	want := "Welcome to Go office hours, Barbara."
	if got != want {
		t.Fatalf("Welcome() = %q, want %q", got, want)
	}
}

func TestWelcomeEmptyFallsBack(t *testing.T) {
	got := Welcome("")
	want := "Welcome to Go office hours, friend."
	if got != want {
		t.Fatalf("Welcome(\"\") = %q, want %q", got, want)
	}
}
