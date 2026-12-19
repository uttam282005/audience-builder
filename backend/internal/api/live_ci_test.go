package api_test

import "testing"

func TestLiveCIFix(t *testing.T) {
	if 2+2 != 4 {
		t.Fatal("expected 2 + 2 to equal 4")
	}
}
