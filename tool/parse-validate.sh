#!/bin/sh
# Script to parse and validate Newspeak source files
# Usage: ./parse-validate.sh <file.ns>

# 1. Read utility functions and ensure directory is tool
if [ ! -f ./newspeak_util.sh ]; then
    printf "\n\nERROR: Run this command from Newspeak 'tool' directory. Current directory=%s. Exiting.\n\n" "$PWD"
    exit 1
fi
. ./newspeak_util.sh
set -o errexit
check_dir_is_tool

# 2. Check that a file argument was provided
if [ -z "$1" ]; then
    printf "\nUsage: %s <file.ns>\n" "$0"
    printf "Example: %s ../NewspeakTypecheckerTesting.ns\n\n" "$0"
    exit 1
fi

FILE_TO_PARSE="$(cd "$(dirname "$1")" && pwd)/$(basename "$1")"

# 3. Check that the file exists
if [ ! -f "$FILE_TO_PARSE" ]; then
    printf "\nERROR: File not found: %s\n\n" "$FILE_TO_PARSE"
    exit 1
fi

printf "\nParsing: %s\n\n" "$(basename "$FILE_TO_PARSE")"

# 4. Parse the file with NewspeakParser on Eurasia (eurasia-tool.sh builds the
#    image from this tree's sources when it is stale). A valid file prints
#    "is syntactically valid"; an invalid one, the parse error.
./eurasia-tool.sh parser "$FILE_TO_PARSE"
