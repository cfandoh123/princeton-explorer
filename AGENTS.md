# Princeton Explorer

- Push tested changes directly to `main` unless the maintainer explicitly requests another workflow. Skip feature branches and pull requests by default.
- Check the latest remote `main` before pushing. Preserve concurrent edits and never force-push.
- Run `npm test` and `npm run build` before pushing.
- After pushing, check the GitHub Pages deployment and the live site. Report whether the update is live, pending, or blocked.
- Check the latest available 2026 campus photos and official maps when editing locations. Distinguish measured dimensions from estimates and compare the rendered view against the reference.
- When only one side of a building is shown, apply its window and wall pattern to all sides. Follow side-specific references when provided.
