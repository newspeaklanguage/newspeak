#!/bin/sh
# Runs one of newspeak's command-line tools on Eurasia's native VM:
#
#   tool/eurasia-tool.sh NAME ARGS...
#
# NAME is parser, prettyprinter, roundtrip, attachmentdiff or testrunner: the
# Eurasia forks in platform/Eurasia/ of NewspeakParser, NewspeakPrettyPrintApp,
# NewspeakRoundTripCheckApp, NewspeakAttachmentDiffApp and NewspeakTestRunner
# (psoup ran the top-level ones until it was retired;
# PSOUP_RETIREMENT_PLAN_2026-12-11.md, step 4). Their output is psoup's.
#
# The tool's image is built from THIS tree's sources (the tree this script is
# in, so a worktree checks its own) by the eurasia checkout beside it
# ($EURASIA, default ../eurasia from the tree's root), with
# eurasia/scripts/tool-image.py, and kept in eurasia/target/ns-tools/<tree>/.
# It is rebuilt, with a note on stderr, whenever it is older than anything it
# is made from (tool-image.py --stale) or than the VM: a stale image gives
# stale answers. A new image is built aside and moved into place, so runs in
# other sessions never see half of one.
#
# The exit status is the VM's (0 when the tool returns): as on psoup, the
# tools report problems in their output, not their status.
set -eu
HERE=$(cd "$(dirname "$0")" && pwd)
NSROOT=$(dirname "$HERE")
EURASIA=$(cd "${EURASIA:-$NSROOT/../eurasia}" && pwd)
E=$NSROOT/platform/Eurasia

[ $# -ge 1 ] || { echo "usage: $0 parser|prettyprinter|roundtrip|attachmentdiff|testrunner ARGS..." >&2; exit 2; }
NAME=$1
shift
case "$NAME" in
    parser)         SOURCES="$E/NewspeakParser.ns" ;;
    prettyprinter)  SOURCES="$E/NewspeakPrettyPrintApp.ns $NSROOT/NewspeakPrettyPrinter.ns" ;;
    roundtrip)      SOURCES="$E/NewspeakRoundTripCheckApp.ns $NSROOT/NewspeakPrettyPrinter.ns" ;;
    attachmentdiff) SOURCES="$E/NewspeakAttachmentDiffApp.ns $NSROOT/NewspeakPrettyPrinter.ns $E/NewspeakRoundTripCheckApp.ns" ;;
    testrunner)     SOURCES="$E/NewspeakTestRunner.ns $NSROOT/Minitest.ns" ;;
    *) echo "$0: no tool named $NAME" >&2; exit 2 ;;
esac

VM=$EURASIA/target/release/eurasia
DIR=$EURASIA/target/ns-tools/$(basename "$NSROOT")/$NAME
IMAGE=$DIR/base.eus

stale() {
    # Nanosecond times, in tool-image.py: sh's -nt compares whole seconds and
    # would miss an edit made in the second the image was written.
    # shellcheck disable=SC2086
    NEWSPEAK=$NSROOT python3 "$EURASIA/scripts/tool-image.py" --stale "$IMAGE" "$VM" $SOURCES
}

if stale; then
    echo "(eurasia-tool: building the $NAME image from $NSROOT)" >&2
    mkdir -p "$DIR"
    BUILD=$DIR.build.$$
    # The image is dated when its build starts, so a source edited during the
    # build still makes it stale.
    touch "$BUILD.start"
    # shellcheck disable=SC2086
    if ! NEWSPEAK=$NSROOT python3 "$EURASIA/scripts/tool-image.py" $SOURCES "$BUILD" > "$DIR.build.log" 2>&1; then
        echo "eurasia-tool: building the $NAME image failed; see $DIR.build.log" >&2
        exit 1
    fi
    touch -r "$BUILD.start" "$BUILD/base.eus"
    mv "$BUILD/base.eus" "$IMAGE"
    rm -r "${BUILD:?}" "$BUILD.start"
fi

exec "$VM" "$IMAGE" "$@"
