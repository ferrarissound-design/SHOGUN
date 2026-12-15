#!/usr/bin/env bash
# Run on a machine authenticated as the repository owner.
set -euo pipefail
cd "$(dirname "$0")/.."
owner="$(gh api user --jq .login)"
repo="$owner/project-shogun"
if [[ ! -e .git ]]; then
  git init -b main
  git add .github .gitignore .prettierignore README.md DATA-USE.md LICENSE index.html package*.json vite.config.js src public lab results test
  git commit -m "PROJECT SHOGUN 初版"
fi
if [[ "$(git branch --show-current)" != main ]]; then echo 'main ブランチで実行してください'; exit 1; fi
if git rev-list main -- private/ public/1607.json '*.kif' '*.kifu' '*.csa' '*.ki2' | grep -q .; then
  echo '公開履歴に棋譜があります。確認してから公開用の履歴を作成してください'; exit 1
fi
if ! gh repo view "$repo" >/dev/null 2>&1; then
  gh repo create "$repo" --public --description 'PROJECT SHOGUN | ブラウザ将棋と自己対局・棋譜学習'
fi
test "$(gh api "repos/$repo" --jq .visibility)" = public
if ! gh api "repos/$repo/pages" --silent 2>/dev/null; then
  gh api "repos/$repo/pages" -X POST -f build_type=workflow --silent
elif [[ "$(gh api "repos/$repo/pages" --jq .build_type)" != workflow ]]; then
  echo 'Settings → Pages → Source を GitHub Actions に変更してください'; exit 1
fi
git -c credential.helper= -c credential.helper="!gh auth git-credential" push "https://github.com/$repo.git" main:main
echo "https://github.com/$repo/actions"
