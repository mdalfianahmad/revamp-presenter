#!/bin/sh
# Linux X11 run of spike (c) under Xvfb with a window manager (xcap needs EWMH).
exec xvfb-run -a sh -c 'openbox & sleep 1; cargo run -q'
