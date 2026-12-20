// Package model defines audience request and response models.
package model

// CountNonEmpty returns the number of items that are not empty strings.
// Whitespace-only strings count as non-empty.
func CountNonEmpty(items []string) int {
	count := 0
	for _, item := range items {
		if item != "" {
			count++
		}
	}
	return count
}

// HasItems reports whether items contains at least one item. It returns false
// for nil or empty slices.
func HasItems(items []string) bool {
	return len(items) > 0
}
