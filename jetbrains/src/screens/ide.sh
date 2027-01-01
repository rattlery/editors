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

RATTLERY_SHOTS="$RUNNER_TEMP/shots" RATTLERY_TOUR="$tour" \
    IDEA_PROPERTIES="$state/idea.properties" IDEA_VM_OPTIONS="$state/idea.vmoptions" \
    timeout 900 xvfb-run -a -s "-screen 0 1600x1000x24" "$RUNNER_TEMP/idea/bin/idea.sh" "$HOME/code/colours"
