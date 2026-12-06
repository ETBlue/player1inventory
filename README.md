# pr-screenshots

This branch holds only screenshots for pull request descriptions.
It never holds code. Nothing in it is ever merged into another branch.

Each PR has one folder, named after the PR's branch with `/` replaced by `-`.
Upload with `scripts/pr-screenshots.sh <folder> <file>...` from any normal
branch of the repo. It prints Markdown image lines pinned to a commit sha.

The repo is public and this branch keeps every image forever.
Use only test or demo data in screenshots.
