#!/bin/sh

# Released under the MIT License at https://opensource.org/license/mit/
# 
# Copyright (c) 2024 "Newspeak authors"
# 
# Permission is hereby granted, free of charge, to any person obtaining a copy
# of this software and associated documentation files (the "Software"), to deal
# in the Software without restriction, including without limitation the rights
# to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
# copies of the Software, and to permit persons to whom the Software is
# furnished to do so, subject to the following conditions:
# 
# The above copyright notice and this permission notice shall be included in all
# copies or substantial portions of the Software.
# 
# THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
# IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
# FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
# AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
# LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
# OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
# SOFTWARE.

##
## Description:
##   This file is sourced by the tool/ scripts: it sets the environment
##   (newspeak_env.sh) and defines check_dir_is_tool. Its psoup deploy
##   functions went when psoup was retired (2026-12-12).
##

#
# Read environment variables for directories needed to build Newspeak.
#
. ./newspeak_env.sh


#
# Performs a heuristic check if the current directory is newspeak's 'tool';
# exits with non-zero if not true, otherwise ends succesfully.
#

check_dir_is_tool() {
    newspeakDir=${PWD%/*}
    currNodeDir=${PWD##*/}
    if [ "${currNodeDir}" != "tool" ] || [ ! -d "${newspeakDir}/platforms/webIDE" ]; then
        echo
        echo "Please change directory to the 'tool' directory of Newspeak before running this command. Current directory(PWD)=$PWD. Exiting."
        echo
        exit 1
    fi
}
