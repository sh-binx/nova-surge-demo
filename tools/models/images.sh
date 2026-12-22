#!/bin/zsh
# 렌더한 초상과 아이콘을 게임용 webp로 줄인다: images.sh <렌더 폴더(hero, icons)> <slice 폴더>
set -e
# 그림마다 여백이 달라 같은 크기로 보이도록 잘라 맞춘다
mkdir -p $1/icons-fit
for f in $1/icons/??.png; do magick $f -trim +repage -resize 164x164 -background none -gravity center -extent 176x176 $1/icons-fit/${f:t}; done
montage $1/icons-fit/??.png -background none -tile 6x4 -geometry 176x176+0+0 $1/icons-atlas.png
magick $1/icons-atlas.png -quality 86 -define webp:alpha-quality=90 -define webp:method=6 $2/fleet/icons.webp
for f in $1/hero/*.png; do magick $f -trim +repage -resize 1040x -quality 82 -define webp:alpha-quality=88 -define webp:method=6 $2/fleet/hero-${f:t:r}.webp; done
