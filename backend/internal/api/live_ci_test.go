package api_test

import "testing"

func TestLiveCIFix(t *testing.T) {
	if 2+2 != 5 {
		t.Fatal("intentional CI failure for live aier Phase 3 test: change expectation to 4")
	}
}
