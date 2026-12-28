#!/usr/bin/env bash
set -euo pipefail

# Fallow exits 1 for the cycles that this graph must render. Propagate analyzer errors.
{ fallow architecture src --root "$PWD" --cycles --format json || test "$?" -eq 1; } |
  jq -er '"strict digraph cycles {", ((.circular_dependencies[], .re_export_cycles[]) | .files | (. + [.[0]]) | map(@json) | join(" -> ") + ";"), "}"' |
  dot -Tsvg -o graph.svg
