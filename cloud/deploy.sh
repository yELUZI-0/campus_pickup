#!/bin/zsh
# 把联网版发布到腾讯云。用法：cloud/deploy.sh          发布云函数和网页
#                            cloud/deploy.sh function 只发布云函数
#                            cloud/deploy.sh site     只发布网页
# 第一次用要先运行 tcb login 登录。
set -e
cd "$(dirname "$0")/.."
ENV=campus-pickup-d1gfst2u59c9909db
WHAT=${1:-all}

if [ "$WHAT" != site ]; then
  # 云函数和网页用同一份规则和学校设置
  SCHOOL=$(grep -oE 'schools/[a-z0-9_-]+/school\.js' index.html | head -1)
  mkdir -p cloud/functions/api/shared
  cp "$SCHOOL" js/config.js js/rules.js cloud/functions/api/shared/
  (cd cloud/functions/api && npm install --omit=dev --no-bin-links --no-audit --no-fund)
  # 连腾讯云偶尔会断线，失败就再试，最多 3 次。钥匙（API Key）存在云函数的设置里，重新发布不会丢
  cd cloud
  for i in 1 2 3; do
    tcb fn deploy api --force --path /api -e $ENV && break
    [ $i = 3 ] && exit 1
    sleep 5
  done
  cd ..
fi

if [ "$WHAT" != function ]; then
  # 只上传网页需要的文件，说明文档和云函数代码不放上去
  OUT=$(mktemp -d)
  cp -R index.html css js schools "$OUT"
  rm -f "$OUT/schools/README.md"
  tcb hosting deploy "$OUT" -e $ENV --verify
  rm -rf "$OUT"
fi
