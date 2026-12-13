/**
 * Settings (2026-12-14): each card is a small tile with its current values; pressing it opens the card as a
 * popup. openTile(page, id) presses the tile and waits for the popup. Tile ids: profile · hours · password ·
 * notifications · ui-style · background · testdata (the demo-only Data card stays a plain card). A popup
 * that is still open is closed first.
 */
async function openTile(page, id) {
  // one popup at a time: close the one that is open (its backdrop covers the tiles)
  const open = page.locator('[role="dialog"]').filter({ has: page.getByRole('button', { name: 'Close', exact: true }) })
  if (await open.count()) await open.last().getByRole('button', { name: 'Close', exact: true }).click()
  await page.getByTestId(`settings-tile-${id}`).click()
  await page.locator('[role="dialog"]').last().waitFor()
}

module.exports = { openTile }
