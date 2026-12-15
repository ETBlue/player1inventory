# Bug: the Shopping page capitalizes vendor names

Date: 2026-12-14. Status: fixed (#647), deployed in release #654 (merge `a954b0267`, 2026-12-14).

## Bug description

A vendor card on the Shopping page showed "iHerb" as "IHerb". Vendor names must show as
stored (root `CLAUDE.md`, *Name Display Convention*; design guide *Tokens › Typography*,
*Name display convention*).

## Root cause

`VendorCartCard` put the class `capitalize` on the name of every card except "No vendor".
It did so since the component was added (`8e6bb2768`). The smoke test only looked for the
text "iHerb". CSS does not change the text in the DOM, so the test passed.

## Fix applied

- The `capitalize` class is gone.
- The prop `isNoVendor` is gone too. It only chose between the two casing classes.

## Test added

`VendorCartCard.stories.test.tsx`, *user sees a vendor name with its own casing on the
Shopping page*: no element around the name has `capitalize`. It failed before the fix.

## PR/commit

See the PR of branch `fix/vendor-cart-card-name-casing`.
