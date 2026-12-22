#!/bin/sh
# The audit's contact sheets from one run of shots.mjs:   sh scripts/visual/sheets.sh <label> <out folder>
B=.cache/visual/$1; S=$2; mkdir -p "$S"
mk() { o=$1; c=$2; w=$3; shift 3; set -- $(for n in "$@"; do echo "$n=$B/$n.png"; done); node scripts/visual/sheet.mjs "$S/$o.jpg" "$c" "$w" "$@"; }
T() { for n in "$@"; do printf 'TOR-%s ' "$n"; done; }
A() { for h in TOR NYR CGY SEA DET WPG; do printf '%s-%s ' $h "$1"; done; }
mk cameras 3 640 $(T cam-broadcast cam-broadcast-faceoff cam-director cam-shot-behind-net cam-ice cam-close cam-goal-broadcast cam-goal-director celebration) &
mk players 3 640 $(T skater-front skater-side skater-back skater-away-front skater-away-back face gloves-stick stick-blade skates) &
mk goalie-net-official 3 640 $(T goalie-front goalie-mask goalie-back net-front net-side puck official official-back goal-light) &
mk rink 3 640 $(T ice-low ice-down ice-scratches centre-logo lines boards glass-corner benches penalty-box) &
mk crowd-roof 3 640 $(T crowd-near crowd-mid crowd-goal glass-from-seats scoreboard roof) &
mk arenas-inside 3 640 $(A arena-wide) $(A arena-end) &
mk arenas-broadcast 3 640 $(A cam-broadcast) $(A scoreboard) &
wait
