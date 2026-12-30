#!/bin/zsh -il
# 더블클릭하면 게임을 켭니다. 창을 닫으면 게임도 꺼집니다.
cd "$(dirname "$0")" || exit 1
URL=http://localhost:5188
open_page() { open -a "ego lite" $URL 2>/dev/null || open $URL; }
if curl -s $URL | grep -q "하늘길 달리기"; then open_page; exit 0; fi
[ -d node_modules ] || npm install || { echo "설치에 실패했어요. 인터넷 연결을 확인해 주세요."; read -k1; exit 1; }
npm run build || { read -k1; exit 1; }
(sleep 1.5; open_page) &
npm run preview
