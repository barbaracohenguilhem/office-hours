// Package desk is a tiny practice package for Go office-hours exercises.
package desk

import "fmt"

// Welcome returns a one-line greeting for someone sitting down at the desk.
func Welcome(name string) string {
	if name == "" {
		name = "friend"
	}
	return fmt.Sprintf("Welcome to Go office hours, %s.", name)
}

// Tip returns the next suggested practice step.
func Tip() string {
	return "Next: open desk/welcome_test.go, change a case, and run go test ./..."
}
