#!/usr/bin/env bash
# Starts the IDE once on the seed project under a virtual display, for one tour of the screens plugin.
set -euo pipefail

tour="$1"
state="$RUNNER_TEMP/ide-$tour"
mkdir -p "$state/log" "$RUNNER_TEMP/shots"

cat > "$state/idea.properties" <<END
idea.config.path=$state/config
idea.system.path=$state/system
idea.log.path=$state/log
idea.plugins.path=$RUNNER_TEMP/plugins
END

cat > "$state/idea.vmoptions" <<END
-Xmx2g
-Didea.trust.all.projects=true
-Didea.initially.ask.config=never
-Dide.show.tips.on.startup.default.value=false
-Dide.no.platform.update=true
-Djb.consents.confirmation.enabled=false
-Djb.privacy.policy.text=<!--999.999-->
END

export RATTLERY_SHOTS="$RUNNER_TEMP/shots" RATTLERY_TOUR="$tour"
export IDEA_PROPERTIES="$state/idea.properties" IDEA_VM_OPTIONS="$state/idea.vmoptions"

# The whole screen is pictured after a while too, which shows what an IDE that hangs is waiting for.
cat > "$state/run.sh" <<END
(sleep 150 && import -window root "$RUNNER_TEMP/shots/screen-$tour.png") &
timeout 600 "$RUNNER_TEMP/idea/bin/idea.sh" "$HOME/code/colours"
END

rm -f "$RUNNER_TEMP/shots/failed.txt"
status=0
xvfb-run -a -s "-screen 0 1600x1000x24" bash "$state/run.sh" || status=$?
if [ "$status" -ne 0 ] || [ -f "$RUNNER_TEMP/shots/failed.txt" ]; then
    tail -n 60 "$state/log/idea.log" || true
    cat "$RUNNER_TEMP/shots/failed.txt" || true
    exit 1
fi
# An error of the plugin in the log is a fault even when every picture came out.
if grep -q "Plugin to blame: Rattlery version" "$state/log/idea.log"; then
    grep -B2 -A20 "SEVERE" "$state/log/idea.log" | head -n 80
    exit 1
fi
