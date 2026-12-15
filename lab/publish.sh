#!/usr/bin/env bash
# The repository is already configured to serve main at /.
set -euo pipefail
cd "$(dirname "$0")/.."
repo=ferrarissound-design/SHOGUN
test "$(git branch --show-current)" = main
if [[ -n "$(git rev-list -1 main -- private/ public/1607.json '*.kif' '*.kifu' '*.csa' '*.ki2')" ]]; then
  echo '公開履歴に棋譜があります。公開用の履歴を確認してください。'
  exit 1
fi
npm test
npm run build
if [[ -n "$(git status --porcelain)" ]]; then
  echo '変更箇所を確認し、配信版とソースをコミットしてください。'
  exit 1
fi
git -c credential.helper= -c credential.helper="!gh auth git-credential" push "https://github.com/$repo.git" main:main
echo "https://ferrarissound-design.github.io/SHOGUN/"
