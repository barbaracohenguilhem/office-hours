// Office Hours — Go starter
//
// Run:  go run .
// Test: go test ./...
package main

import (
	"fmt"
	"os"

	"office-hours/learn-go/desk"
)

func main() {
	name := "Barbara"
	if len(os.Args) > 1 {
		name = os.Args[1]
	}

	note := desk.Welcome(name)
	fmt.Println(note)
	fmt.Println(desk.Tip())
}
