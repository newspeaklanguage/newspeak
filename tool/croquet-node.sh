# Sourced from the reflector launchers with REFLECTOR set. Older versions
# of jsonwebtoken's dependencies use SlowBuffer, removed in Node 25.
# Check the installed dependency so a newer checkout can use newer Node.
select_croquet_node() {
    for candidate in "${CROQUET_NODE:-}" "$(command -v node || true)" \
        "$HOME/.local/share/fnm/aliases/default/bin/node" \
        "$HOME"/.local/share/fnm/node-versions/v*/installation/bin/node \
        "${EMSDK:-$HOME/software/emsdk-main}"/node/2*/bin/node; do
        [ -x "$candidate" ] || continue
        if (cd "$REFLECTOR" && "$candidate" -e 'require("jsonwebtoken")') 2>/dev/null; then
            CROQUET_NODE=$candidate
            return 0
        fi
    done
    echo "Cannot load the reflector's jsonwebtoken dependency. Check npm install and set CROQUET_NODE to a compatible executable (e.g. Node 22)." >&2
    return 1
}
