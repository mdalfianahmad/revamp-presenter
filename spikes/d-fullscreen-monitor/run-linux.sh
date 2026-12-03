#!/bin/sh
# Linux X11 run of spike (d) under Xvfb with a window manager (fullscreen needs EWMH).
exec xvfb-run -a sh -c 'openbox & sleep 1; cargo run -q'
