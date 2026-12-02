#!/bin/bash
# 4 個瀏覽器同時渲染 1800 格，最後接起來
cd "$(dirname "$0")"; mkdir -p build; rm -f build/part*.mp4
for i in 0 1 2 3; do node capture.cjs $((i*450)) $(((i+1)*450)) build/part$i.mp4 & done
wait
printf "file 'part0.mp4'\nfile 'part1.mp4'\nfile 'part2.mp4'\nfile 'part3.mp4'\n" > build/list.txt
ffmpeg -y -v error -f concat -i build/list.txt -c copy build/video_silent.mp4
echo done
