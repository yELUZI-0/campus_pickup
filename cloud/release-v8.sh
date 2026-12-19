#!/bin/zsh
# 从第七版升级，不重置测试数据。失败时停止，排除问题后可以重跑。
set -eu
cd "$(dirname "$0")/.."
export PATH="$PATH:$HOME/.npm-global/bin"
[[ "$(git branch --show-current)" == main && "$(git rev-parse HEAD)" == "$(git rev-parse 'v8^{commit}')" && -z "$(git status --porcelain)" ]] || {
  echo '请在干净的 main 分支上发布 v8。' >&2
  exit 1
}
node --test
git push --dry-run --atomic origin main refs/tags/v8
# 只替换已有查询函数，保留表、数据和现有授权。
sql=$(sed -n '/^create or replace function public.load_state(/,/^end \$\$;/p' cloud/schema.sql)
[[ "$sql" == *'language plpgsql stable'* && "$sql" == *'end $$;' ]] || exit 1
env_id=$(node -p "require('./cloud/cloudbaserc.json').envId")
tcb db execute -e "$env_id" --sql "$sql" --json
cloud/deploy.sh
git push --atomic origin main refs/tags/v8
