"""Generate library/tests/library-cases.tsv and library/tests/library-host.spectec.

Run from emmanuel/spectec:
  python3 library/tests/gen_library.py library/tests/library-cases.tsv library/tests/library-host.spectec

The fixture host parser is a table; its entries are derived here by a small
parser for the restricted code the tests use (unary and keyword sends whose
arguments are the constants of CONST or markup literals, separated by ". ",
no comments, no escapes). Expected trees, errors, and printed sources are
hand-written, never computed.
"""
import re
import sys

ESC = {'\\': '\\\\', '\n': '\\n', '\t': '\\t', '\r': '\\r'}
def q(ch): return '"%s"' % ESC.get(ch, ch)
def chars(s): return ' '.join(q(c) for c in s) if s else 'eps'
def sp(i, j): return '(SPAN %d %d)' % (i, j)
def seq(*xs): return '(%s)' % ' '.join(xs) if xs else '(eps)'

# Host constants: code text -> id of $const in tests/host-eval-fixtures.spectec.
CONST = {"#intro": 1001, "'x := 1'": 1002, "#smalltalk": 1003, "'<hr>'": 1004,
         "nil": 1005, "#fig": 1006, "'Hamlet'": 1007, "#plot": 1008,
         "aClosure": 5}
OPEN, CLOSE = '[\\', '\\]'
SRCNAME = ['doc']   # the source being parsed, recorded in every literal

# ---- Deriving the fixture host parser from sources.
host = []
def H(pieces, result):
    if (pieces, result) not in host: host.append((pieces, result))

def parse_bracket(src, i):
    """src[i:] starts just after an opening [\\ of a message bracket. Registers
    the bracket with the host table; returns (stmts, index after \\])."""
    pieces, stmts, cur = [], [], None   # cur: [start, end, keywords, args]
    seg_start, j = i, i
    def flush_src(end):
        if end > seg_start:
            pieces.append('(HSRC (%s) %s)' % (chars(src[seg_start:end]), sp(seg_start, end)))
    def finish():
        nonlocal cur
        if cur:
            start, end, kws, args = cur
            stmts.append('(SEND (eps) "%s" %s %s)' % (''.join(kws), seq(*args), sp(start, end)))
            cur = None
    while True:
        if src.startswith(CLOSE, j):
            flush_src(j); finish(); break
        c = src[j]
        if c == ' ':
            j += 1; continue
        if c != '{' and src.startswith('. ', j) or (c == '.' and src.startswith(CLOSE, j + 1)):
            finish(); j += 1; continue
        if src.startswith(OPEN, j):                      # a markup literal argument
            flush_src(j)
            lit, k = parse_literal(src, j)
            pieces.append('(HHOLE %s)' % lit)
            cur[3].append('(HOSTEXPR 1 (%s))' % lit); cur[1] = k
            seg_start = j = k; continue
        m = re.compile(r"\{[^}]*\}|'[^']*'|#\w+|nil|\w+:|\w+").match(src, j)
        assert m, (src, j)
        tokn = m.group(0)
        if tokn.endswith(':'):
            if cur is None: cur = [j, m.end(), [], []]
            cur[2].append(tokn); cur[1] = m.end()
        elif tokn in CONST:
            cur[3].append('(HOSTEXPR %d eps)' % CONST[tokn]); cur[1] = m.end()
        else:
            assert cur is None, (src, j)
            cur = [j, m.end(), [tokn], []]
        j = m.end()
    H(' '.join(pieces), 'STMTS %s' % seq(*stmts))
    return stmts, j + 2

def parse_literal(src, i):
    """src[i:] starts with the [\\ of a markup literal; returns its AST and the
    index after its \\]."""
    j, nodes, text_start = i + 2, [], i + 2
    while True:
        if src.startswith(CLOSE, j):
            if j > text_start:
                nodes.append('(FINAL (%s) %s)' % (chars(src[text_start:j]), sp(text_start, j)))
            return '(MARKUP "%s" %s %s)' % (SRCNAME[0], seq(*nodes), sp(i, j + 2)), j + 2
        if src.startswith(OPEN, j):
            text = src[text_start:j]
            stmts, k = parse_bracket(src, j + 2)
            nodes.append('(BLOCK %s %s %s %s)' % ('(%s)' % chars(text) if text else '(eps)',
                                                   sp(text_start, j), seq(*stmts), sp(text_start, k)))
            j = text_start = k; continue
        assert src[j] != '\\', 'no escapes in library tests'
        j += 1

def register(src):
    j = 0
    while True:
        k = src.find(OPEN, j)
        if k < 0: return
        _, j = parse_bracket(src, k + 2)

# ---- Expected values, hand-written, with every span erased.
Z = '(SPAN 0 0)'
def S(sel, *args): return '(SEND (eps) "%s" %s %s)' % (sel, seq(*args), Z)
def C(code): return '(HOSTEXPR %d eps)' % CONST[code]
def MK(*nodes): return '(MARKUP "doc" %s %s)' % (seq(*nodes), Z)
def LIT(*nodes): return '(HOSTEXPR 1 (%s))' % MK(*nodes)
def FIN(u): return '(FINAL (%s) %s)' % (chars(u), Z)
def BLK(u, *stmts): return '(BLOCK %s %s %s %s)' % ('(%s)' % chars(u) if u else '(eps)', Z, seq(*stmts), Z)
def st(name, *vals): return '(STATE "%s" %s)' % (name, seq(*vals) if vals else 'eps')
def T(state, items, msgs, flag='CLOSED'): return '(TREE %s %s %s %s)' % (state, seq(*items), seq(*msgs), flag)
def run(u): return '(RUN (%s) %s)' % (chars(u), Z)
def stray(u): return '(STRAY (%s) %s)' % (chars(u), Z)
def sub(t): return '(SUB %s)' % t
def mut(s): return '(MUT %s)' % s
def dnu(s): return '(DNU %s)' % s
def refused(s): return '(REFUSED %s)' % s
def strv(u): return '(STRV %s)' % seq(chars(u))
def sym(x): return strv(x)   # a symbol #x is the string literal 'x'
NIL = 'NILV'
def inline(u):
    """The tree value of the literal [\\u\\]: a single run."""
    return '(TREEV %s %s)' % (MK(FIN(u)), T(st('inline'), [run(u)], []))
def para(*items, closer=True):
    return sub(T(st('para'), list(items), [S('paragraph')] + ([S('endParagraph')] if closer else [])))
def simple(name, opener, closer, *items, flag='CLOSED'):
    return sub(T(st(name), list(items), [S(opener)] + ([S(closer)] if closer else []), flag))
def doc(fields, items, msgs=(), align=NIL):
    # fields: title, subtitle, background, page, then the authors; the
    # title's alignment (title:aligned:) goes after the page.
    return T(st('doc', *(tuple(fields[:4]) + (align,) + tuple(fields[4:]))), items, list(msgs))
DOCF = (NIL, NIL, NIL, NIL)   # title, subtitle, background, page; no authors

rows = []
def rel(name, relation, query, expected, truth='true'):
    rows.append((name, 'relation', relation, query + ' => (' + expected + ')', truth))
def tree(name, src, expected):
    register(src); rel(name, 'LibTree', '(HOSTSTATE 0, %s)' % chars(src), expected)
def errors(name, src, lib, core):
    register(src); rel(name, 'LibErrors', '(HOSTSTATE 0, %s)' % chars(src), '%s, %s' % (seq(*lib), seq(*core)))
def roundtrip(name, src, printed):
    register(src); register(printed)
    rel(name, 'LibRoundTrip', '(HOSTSTATE 0, %s)' % chars(src), '%s, true, true' % chars(printed))

rows.append('# The standard library (Section 6). Trees are compared in canonical form.')

# Title, author, and nested sections.
W1 = ("[\\title: [\\Hamlet\\]. author: 'Hamlet'\\][\\section: #intro\\][\\paragraph\\]To be."
      "[\\endParagraph. section: #plot\\][\\paragraph\\]Or not.[\\endParagraph. endSection. endSection\\]")
s_title = S('title:', LIT(FIN('Hamlet'))); s_author = S('author:', C("'Hamlet'"))
sec2 = sub(T(st('section', '(INTV 2)', sym('plot'), NIL), [para(run('Or not.'))],
             [S('section:', C('#plot')), S('endSection')]))
sec1 = sub(T(st('section', '(INTV 1)', sym('intro'), NIL), [para(run('To be.')), sec2],
             [S('section:', C('#intro')), S('endSection')]))
tree('lib-sections', W1, doc((inline('Hamlet'), NIL, NIL, NIL, strv('Hamlet')), [mut(s_title), mut(s_author), sec1],
                             [s_title, s_author]))
roundtrip('lib-sections-roundtrip', W1,
          "[\\title: [\\Hamlet\\]\\][\\author: 'Hamlet'\\][\\section: #intro\\][\\paragraph\\]To be.[\\endParagraph\\]"
          "[\\section: #plot\\][\\paragraph\\]Or not.[\\endParagraph\\][\\endSection\\][\\endSection\\]")

# The table of the design notes.
W2 = ("[\\table. headerRow. cell\\]Act[\\endCell. cell\\]Scenes[\\endCell. endRow\\]\n"
      "[\\row. cell\\]I[\\endCell. cell\\]5[\\endCell. endRow\\]\n[\\endTable\\]")
def cell(*items, flag='CLOSED'): return simple('cell', 'cell', 'endCell', *items, flag=flag)
tbl = sub(T(st('table', NIL, NIL), [
    simple('headerRow', 'headerRow', 'endRow', cell(run('Act')), cell(run('Scenes'))),
    simple('row', 'row', 'endRow', cell(run('I')), cell(run('5')))], [S('table'), S('endTable')]))
tree('lib-table', W2, doc(DOCF, [tbl]))
roundtrip('lib-table-roundtrip', W2,
          "[\\table\\][\\headerRow\\][\\cell\\]Act[\\endCell\\][\\cell\\]Scenes[\\endCell\\][\\endRow\\]"
          "[\\row\\][\\cell\\]I[\\endCell\\][\\cell\\]5[\\endCell\\][\\endRow\\][\\endTable\\]")

# Cells: the shorthand is trimmed; flow content drops layout; mixing is rejected.
W3 = ("[\\table. row. cell\\] x [\\endCell. cell\\] [\\paragraph\\]y[\\endParagraph\\] "
      "[\\endCell. cell\\]x[\\paragraph\\]y[\\endParagraph. endCell. endRow. endTable\\]")
mixed = T(st('cell'), [run('x'), para(run('y'))], [S('cell'), S('endCell')], 'REJECTED')
tree('lib-cells', W3, doc(DOCF, [sub(T(st('table', NIL, NIL), [simple('row', 'row', 'endRow',
    cell(run('x')), cell(para(run('y'))), sub(mixed))], [S('table'), S('endTable')]))]))
errors('lib-cells-errors', W3, ['(REJECTEDBLOCK %s)' % seq(S('cell'), S('endCell'))],
       ['(REJECTEDBLOCK %s)' % seq(S('cell'), S('endCell'))])
roundtrip('lib-cells-roundtrip', W3,
          "[\\table\\][\\row\\][\\cell\\]x[\\endCell\\][\\cell\\][\\paragraph\\]y[\\endParagraph\\][\\endCell\\]"
          "[\\cell\\]x[\\paragraph\\]y[\\endParagraph\\][\\endCell\\][\\endRow\\][\\endTable\\]")

# Lists: items hold flow content; each list has its own closer.
W4 = ("[\\list. item. paragraph\\]a[\\endParagraph. endItem. endList. numberedList. item\\]b"
      "[\\endItem. endList. endNumberedList\\]")
tree('lib-lists', W4, doc(DOCF, [
    simple('list', 'list', 'endList', simple('item', 'item', 'endItem', para(run('a')))),
    simple('numbered', 'numberedList', 'endNumberedList',
           simple('item', 'item', 'endItem', stray('b')), dnu(S('endList')))]))

# Refusals: a second title, a bad argument, a relabelled section.
W5 = ("[\\title: [\\A\\]. title: [\\B\\]. subtitle: nil. section: #intro. label: #fig. "
      "label: 'x := 1'. label: #plot\\][\\endSection\\]")
s_ta, s_tb, s_sub = S('title:', LIT(FIN('A'))), S('title:', LIT(FIN('B'))), S('subtitle:', C('nil'))
s_l1, s_l2, s_l3 = S('label:', C('#fig')), S('label:', C("'x := 1'")), S('label:', C('#plot'))
sec5 = sub(T(st('section', '(INTV 1)', sym('intro'), sym('fig')), [mut(s_l1), refused(s_l2), refused(s_l3)],
             [S('section:', C('#intro')), s_l1, S('endSection')]))
tree('lib-refusals', W5, doc((inline('A'), NIL, NIL, NIL), [mut(s_ta), refused(s_tb), refused(s_sub), sec5], [s_ta]))
leaf = lambda s: '(ERRORLEAF (REFUSED %s))' % s
errors('lib-refusals-errors', W5, [leaf(s_tb), leaf(s_sub), leaf(s_l2), leaf(s_l3)],
       [leaf(s_tb), leaf(s_sub), leaf(s_l2), leaf(s_l3)])
roundtrip('lib-refusals-roundtrip', W5,
          "[\\title: [\\A\\]\\][\\title: [\\B\\]\\][\\subtitle: nil\\][\\section: #intro\\][\\label: #fig\\]"
          "[\\label: 'x := 1'\\][\\label: #plot\\][\\endSection\\]")

# A taken title is refused without interpreting its argument; a label must be a string.
W5b = "[\\title: [\\A\\]. title: nil. section: #intro. label: nil\\][\\endSection\\]"
s_tf, s_lx = S('title:', C('nil')), S('label:', C('nil'))
sec5b = sub(T(st('section', '(INTV 1)', sym('intro'), NIL), [refused(s_lx)],
              [S('section:', C('#intro')), S('endSection')]))
tree('lib-refusal-args', W5b, doc((inline('A'), NIL, NIL, NIL), [mut(s_ta), refused(s_tf), sec5b], [s_ta]))


# Displays, a figure, and a quote. A figure opens with its caption and a
# quote with its attribution, taken as inline content.
W6 = ("[\\verbatim: 'x := 1'. codeBlock: 'x := 1'. codeBlock: 'x := 1' language: #smalltalk. html: nil. "
      "figureWithCaption: [\\A plot\\]. html: '<hr>'. label: #plot. endFigure. quoteWithAttribution: [\\Hamlet\\]. "
      "paragraph\\]To be.[\\endParagraph. endQuote\\]")
def leafb(s, state): return sub(T(state, [], [s]))
s_v, s_c1 = S('verbatim:', C("'x := 1'")), S('codeBlock:', C("'x := 1'"))
s_c2, s_h1 = S('codeBlock:language:', C("'x := 1'"), C('#smalltalk')), S('html:', C('nil'))
s_h2, s_cap, s_lab = S('html:', C("'<hr>'")), S('figureWithCaption:', LIT(FIN('A plot'))), S('label:', C('#plot'))
s_att = S('quoteWithAttribution:', LIT(FIN('Hamlet')))
fig = sub(T(st('figure', inline('A plot'), sym('plot')),
            [leafb(s_h2, st('html', strv('<hr>'))), mut(s_lab)],
            [s_cap, s_lab, S('endFigure')]))
quote = sub(T(st('quote', inline('Hamlet')), [para(run('To be.'))],
              [s_att, S('endQuote')]))
tree('lib-displays', W6, doc(DOCF, [
    leafb(s_v, st('verbatim', strv('x := 1'))),
    leafb(s_c1, st('codeBlock', strv('x := 1'), sym('newspeak'))),
    leafb(s_c2, st('codeBlock', strv('x := 1'), sym('smalltalk'))),
    refused(s_h1), fig, quote]))
roundtrip('lib-displays-roundtrip', W6,
          "[\\verbatim: 'x := 1'\\][\\codeBlock: 'x := 1'\\][\\codeBlock: 'x := 1' language: #smalltalk\\]"
          "[\\html: nil\\][\\figureWithCaption: [\\A plot\\]\\][\\html: '<hr>'\\][\\label: #plot\\][\\endFigure\\]"
          "[\\quoteWithAttribution: [\\Hamlet\\]\\][\\paragraph\\]To be.[\\endParagraph\\][\\endQuote\\]")

# nil gives no attribution or caption. There is no quote or figure without
# one, and no attribution: or caption: message.
W6q = ("[\\quote. figure. quoteWithAttribution: nil. attribution: [\\X\\]. paragraph\\]x[\\endParagraph. endQuote. "
       "figureWithCaption: nil. caption: [\\X\\]. endFigure\\]")
s_qn, s_fn = S('quoteWithAttribution:', C('nil')), S('figureWithCaption:', C('nil'))
tree('lib-unattributed', W6q, doc(DOCF, [dnu(S('quote')), dnu(S('figure')),
    sub(T(st('quote', NIL), [dnu(S('attribution:', LIT(FIN('X')))), para(run('x'))], [s_qn, S('endQuote')])),
    sub(T(st('figure', NIL, NIL), [dnu(S('caption:', LIT(FIN('X'))))], [s_fn, S('endFigure')]))]))

# Amplets: a host value (the closure of the amplet's code) is a display in
# flow content and an inline leaf in a paragraph; anything else is refused.
W6b = "[\\amplet: aClosure. paragraph\\]See [\\amplet: aClosure\\] here.[\\endParagraph. amplet: 'x := 1'\\]"
s_am, s_amx = S('amplet:', C('aClosure')), S('amplet:', C("'x := 1'"))
tree('lib-amplets', W6b, doc(DOCF, [
    leafb(s_am, st('amplet', '(HOSTV 5)')),
    para(run('See '), leafb(s_am, st('inlineAmplet', '(HOSTV 5)')), run(' here.')),
    refused(s_amx)]))
errors('lib-amplets-errors', W6b, [leaf(s_amx)], [leaf(s_amx)])
roundtrip('lib-amplets-roundtrip', W6b,
          "[\\amplet: aClosure\\][\\paragraph\\]See [\\amplet: aClosure\\] here.[\\endParagraph\\][\\amplet: 'x := 1'\\]")

# Labelled amplets (eq:lib-amplet-label): as amplet:, with a label, a string
# (a symbol is one); a label that is not a string, or code that is not a host
# value, is refused.
CONST.update({"#a1": 1070, "#a2": 1071})
W6l = ("[\\amplet: aClosure label: #a1. paragraph\\]See [\\amplet: aClosure label: #a2\\] here.[\\endParagraph. "
       "amplet: aClosure label: nil. amplet: 'x := 1' label: #a1\\]")
s_al1, s_al2 = S('amplet:label:', C('aClosure'), C('#a1')), S('amplet:label:', C('aClosure'), C('#a2'))
s_aln, s_alx = S('amplet:label:', C('aClosure'), C('nil')), S('amplet:label:', C("'x := 1'"), C('#a1'))
tree('lib-amplet-label', W6l, doc(DOCF, [
    leafb(s_al1, st('amplet', '(HOSTV 5)', sym('a1'))),
    para(run('See '), leafb(s_al2, st('inlineAmplet', '(HOSTV 5)', sym('a2'))), run(' here.')),
    refused(s_aln), refused(s_alx)]))
errors('lib-amplet-label-errors', W6l, [leaf(s_aln), leaf(s_alx)], [leaf(s_aln), leaf(s_alx)])
roundtrip('lib-amplet-label-roundtrip', W6l,
          "[\\amplet: aClosure label: #a1\\][\\paragraph\\]See [\\amplet: aClosure label: #a2\\] here.[\\endParagraph\\]"
          "[\\amplet: aClosure label: nil\\][\\amplet: 'x := 1' label: #a1\\]")

# The amplets of a tree, in document order, with their labels, and the
# duplicates: the labelled ones whose label an earlier amplet has
# (eq:lib-amplet-labels). An unlabelled amplet is never a duplicate, and one
# in a field (a heading) counts in its place.
def ampletat(label, *steps): return '(AMPLETAT (%s) %s)' % (' '.join(steps) if steps else 'eps', label)
def amplets(name, src, all_, dups):
    register(src); rel(name, 'LibAmplets', '(HOSTSTATE 0, %s)' % chars(src), '%s, %s' % (seq(*all_), seq(*dups)))
W6d = ("[\\section: [\\H[\\amplet: aClosure label: #a2\\]\\]. amplet: aClosure label: #a1. paragraph\\]x"
       "[\\amplet: aClosure\\][\\amplet: aClosure\\][\\endParagraph. amplet: aClosure label: #a1. endSection. "
       "amplet: aClosure label: #a2\\]")
amplets('lib-amplet-labels', W6d,
        [ampletat(sym('a2'), '(INTO 0)', '(FIELDOF 0)', '(INTO 1)'),
         ampletat(sym('a1'), '(INTO 0)', '(INTO 0)'),
         ampletat('NILV', '(INTO 0)', '(INTO 1)', '(INTO 1)'),
         ampletat('NILV', '(INTO 0)', '(INTO 1)', '(INTO 2)'),
         ampletat(sym('a1'), '(INTO 0)', '(INTO 2)'),
         ampletat(sym('a2'), '(INTO 1)')],
        [ampletat(sym('a1'), '(INTO 0)', '(INTO 2)'),
         ampletat(sym('a2'), '(INTO 1)')])

# Errors inside a title are the library's to report; the core does not see them.
W7 = "[\\title: [\\x[\\endParagraph\\]\\]\\]"
errors('lib-title-errors', W7, ['(ERRORLEAF (DNU %s))' % S('endParagraph')], [])

# A horizontal line: a display, so not understood in a paragraph.
W6c = "[\\hline. paragraph\\]a[\\hline\\]b[\\endParagraph. section: #intro. hline. endSection\\]"
s_hl = S('hline')
tree('lib-hline', W6c, doc(DOCF, [
    leafb(s_hl, st('hline')),
    para(run('a'), dnu(s_hl), run('b')),
    sub(T(st('section', '(INTV 1)', sym('intro'), NIL), [leafb(s_hl, st('hline'))],
          [S('section:', C('#intro')), S('endSection')]))]))
roundtrip('lib-hline-roundtrip', W6c,
          "[\\hline\\][\\paragraph\\]a[\\hline\\]b[\\endParagraph\\][\\section: #intro\\][\\hline\\][\\endSection\\]")

# A closer sent to the wrong block is not understood.
W8 = "[\\paragraph\\]a [\\emphasis\\]b[\\endStrong. endEmphasis. endParagraph\\]"
tree('lib-wrong-closer', W8, doc(DOCF, [para(run('a '), simple('emph', 'emphasis', 'endEmphasis', run('b'), dnu(S('endStrong'))))]))

# Text directly in a table is stray; a section opens only in a document or section.
W9 = "[\\table\\]oops[\\endTable. quoteWithAttribution: nil. section: #intro\\]"
s_q9 = S('quoteWithAttribution:', C('nil'))
tree('lib-misplaced', W9, doc(DOCF, [simple('table', 'table', 'endTable', stray('oops')).replace('(STATE "table" eps)', '(STATE "table" (NILV NILV))'),
                                     sub(T(st('quote', NIL), [dnu(S('section:', C('#intro')))], [s_q9], 'UNCLOSED'))]))
errors('lib-misplaced-errors', W9,
       ['(ERRORLEAF %s)' % stray('oops'), '(UNCLOSEDBLOCK %s)' % seq(s_q9), '(ERRORLEAF (DNU %s))' % S('section:', C('#intro'))],
       ['(ERRORLEAF %s)' % stray('oops'), '(UNCLOSEDBLOCK %s)' % seq(s_q9), '(ERRORLEAF (DNU %s))' % S('section:', C('#intro'))])


# ---- Editing (Section 7). Expected sources are hand-written.
CONST.update({"actTitle": 1009, "standardTitle": 1010, "'Act I'": 1011, "'y := 2'": 1012,
              "scratchTitle": 1013, "'http://x'": 1015, "'http://y'": 1016,
              "#large": 1017, "#small": 1018, "#xLarge": 1019})
TEMPLATES = "standardTitle = ( ^[\\The Play\\] )"
SRCNAME[0] = 'Templates'
template_lit, _ = parse_literal(TEMPLATES, TEMPLATES.index(OPEN))
SRCNAME[0] = 'doc'
extra_defs = ['def $const(1010) = LITV %s' % template_lit]

def image(doc, templates):
    es = ['(ENTRY "doc" (%s))' % chars(doc)]
    if templates: es.append('(ENTRY "Templates" (%s))' % chars(TEMPLATES))
    return ' '.join(es)
def path(*xs): return '(%s)' % ' '.join(xs) if xs else '(eps)'
def INTO(i): return '(INTO %d)' % i
def FLD(j): return '(FIELDOF %d)' % j
def GAPP(st, i): return '(GAP %s %d)' % (st, i)
def INP(st, i, k): return '(IN %s %d %d)' % (st, i, k)
def TXTI(u): return '(ITEXT (%s) %s)' % (chars(u), Z)
def NEWS(sel): return '(ISTMT (SEND (eps) "%s" (eps) %s))' % (sel, Z)
CARET = '\u2038'   # marks the caret in a hand-written expected source
def ex(p): return p if p.startswith('(AT ') or p.startswith('(EXACT ') else '(EXACT %s)' % p
def AT(p, a): return '(AT %s (%s))' % (p, a)
def REPLACE(p, q, *items, after=()): return '(REPLACE %s %s %s (AFTERCARET %s))' % (ex(p), ex(q), seq(*items), seq(*after))
def SPLIT(p, lv): return '(SPLIT %s %d)' % (ex(p), lv)
def STYLE(p, q, x): return '(STYLE %s %s "%s")' % (ex(p), ex(q), x)
def VSTYLE(p, q, sigma): return '(VSTYLE %s %s %s)' % (ex(p), ex(q), sigma)
def UNSTYLE(p, q, x): return '(UNSTYLE %s %s "%s")' % (ex(p), ex(q), x)
def plain(src): return src.replace(CARET, '')
def mark(src, before=None):
    """src with the caret just before the one occurrence of `before`, or at
    the end."""
    if before is None: return src + CARET
    assert src.count(before) == 1, (src, before)
    i = src.index(before)
    return src[:i] + CARET + src[i:]
def edited(src, name='doc'):
    """The expected result: the source, and the caret where it is marked;
    an unmarked source means the caret stays where it was."""
    assert src.count(CARET) <= 1
    pos = 'SAMECARET' if CARET not in src else '(CARETAT %d)' % src.index(CARET)
    return 'EDITED "%s" (%s) %s' % (name, chars(plain(src)), pos)
def refusedE(*offers): return 'REFUSEDEDIT %s' % seq(*offers)
def edit(name, doc, op, result, templates=False, out=None):
    register(doc)
    if out is not None: register(plain(out))
    rel(name, 'Edit', '(%s, "doc", HOSTSTATE 0, STATE "doc" (NILV NILV NILV NILV NILV), %s)'
        % (image(doc, templates), op), result)

# Links: an inline block whose target is a string; its text is inline
# content, without links. A target that is not a string is refused.
W10 = "[\\paragraph\\]See [\\link: 'http://x'\\]the [\\emphasis\\]site[\\endEmphasis. endLink\\] now.[\\endParagraph\\]"
s_lk = S('link:', C("'http://x'"))
tree('lib-links', W10, doc(DOCF, [para(run('See '),
    sub(T(st('link', strv('http://x')), [run('the '), simple('emph', 'emphasis', 'endEmphasis', run('site'))],
          [s_lk, S('endLink')])),
    run(' now.'))]))
roundtrip('lib-links-roundtrip', W10,
          "[\\paragraph\\]See [\\link: 'http://x'\\]the [\\emphasis\\]site[\\endEmphasis\\][\\endLink\\] now.[\\endParagraph\\]")
W10b = "[\\paragraph\\]a[\\link: nil\\]b[\\link: 'http://x'. link: 'http://x'\\]c[\\endLink. endParagraph\\]"
s_ln = S('link:', C('nil'))
tree('lib-link-refusals', W10b, doc(DOCF, [para(run('a'), refused(s_ln), run('b'),
    sub(T(st('link', strv('http://x')), [dnu(s_lk), run('c')], [s_lk, S('endLink')])))]))

# Underline, strikethrough, subscript, and superscript: inline styles, as
# emphasis is; each has its own closer, and they nest in links.
W11 = ("[\\paragraph\\]a[\\underline\\]b[\\endUnderline. strikethrough\\]c[\\endStrong. endStrikethrough\\]"
       "H[\\subscript\\]2[\\endSubscript\\]O[\\link: 'http://x'. superscript\\]n[\\endSuperscript. endLink. endParagraph\\]")
tree('lib-styles', W11, doc(DOCF, [para(run('a'),
    simple('underline', 'underline', 'endUnderline', run('b')),
    simple('strikethrough', 'strikethrough', 'endStrikethrough', run('c'), dnu(S('endStrong'))),
    run('H'), simple('subscript', 'subscript', 'endSubscript', run('2')), run('O'),
    sub(T(st('link', strv('http://x')), [simple('superscript', 'superscript', 'endSuperscript', run('n'))],
          [s_lk, S('endLink')])))]))
roundtrip('lib-styles-roundtrip', W11,
          "[\\paragraph\\]a[\\underline\\]b[\\endUnderline\\][\\strikethrough\\]c[\\endStrong\\][\\endStrikethrough\\]"
          "H[\\subscript\\]2[\\endSubscript\\]O[\\link: 'http://x'\\][\\superscript\\]n[\\endSuperscript\\][\\endLink\\][\\endParagraph\\]")

# A background: a string naming an image, set once, and only on the document.
W12 = ("[\\background: nil. background: 'Hamlet'. background: 'x := 1'. title: [\\A\\]\\]"
       "[\\paragraph\\]a[\\background: 'Hamlet'\\][\\endParagraph\\]")
s_bn, s_bh, s_bx = S('background:', C('nil')), S('background:', C("'Hamlet'")), S('background:', C("'x := 1'"))
tree('lib-background', W12, doc((inline('A'), NIL, strv('Hamlet'), NIL),
    [refused(s_bn), mut(s_bh), refused(s_bx), mut(s_ta), para(run('a'), dnu(s_bh))], [s_bh, s_ta]))
errors('lib-background-errors', W12, [leaf(s_bn), leaf(s_bx), '(ERRORLEAF (DNU %s))' % s_bh],
       [leaf(s_bn), leaf(s_bx), '(ERRORLEAF (DNU %s))' % s_bh])
roundtrip('lib-background-roundtrip', W12,
          "[\\background: nil\\][\\background: 'Hamlet'\\][\\background: 'x := 1'\\][\\title: [\\A\\]\\]"
          "[\\paragraph\\]a[\\background: 'Hamlet'\\][\\endParagraph\\]")

# The stylesheet (the fixture's: the default template's). A style takes
# any arguments (whether they fit is its look's to say, in the view), so
# textColor: nil is a style all the same; an inline style is not understood
# in flow content, nor a flow style (align:) in a paragraph.
W14 = ("[\\paragraph\\]a[\\textColor: 'Hamlet'\\]b[\\endTextColor\\]c[\\textColor: nil\\]x[\\endTextColor. align: 'Hamlet'\\]d[\\endParagraph\\]"
       "[\\align: 'Hamlet'. paragraph\\]e[\\endParagraph. endAlign. textColor: 'Hamlet'\\]")
s_co, s_cn, s_al = S('textColor:', C("'Hamlet'")), S('textColor:', C('nil')), S('align:', C("'Hamlet'"))
tree('lib-sheet', W14, doc(DOCF, [
    para(run('a'), sub(T(st('textColor:', strv('Hamlet')), [run('b')], [s_co, S('endTextColor')])), run('c'),
         sub(T(st('textColor:', NIL), [run('x')], [s_cn, S('endTextColor')])), dnu(s_al), run('d')),
    sub(T(st('align:', strv('Hamlet')), [para(run('e'))], [s_al, S('endAlign')])),
    dnu(s_co)]))
roundtrip('lib-sheet-roundtrip', W14,
          "[\\paragraph\\]a[\\textColor: 'Hamlet'\\]b[\\endTextColor\\]c[\\textColor: nil\\]x[\\endTextColor\\][\\align: 'Hamlet'\\]d[\\endParagraph\\]"
          "[\\align: 'Hamlet'\\][\\paragraph\\]e[\\endParagraph\\][\\endAlign\\][\\textColor: 'Hamlet'\\]")

# The page: a string, set once, only on the document.
W15 = "[\\page: nil. page: 'Hamlet'. page: 'x := 1'\\]"
s_pn, s_ph, s_px = S('page:', C('nil')), S('page:', C("'Hamlet'")), S('page:', C("'x := 1'"))
tree('lib-page', W15, doc((NIL, NIL, NIL, strv('Hamlet')), [refused(s_pn), mut(s_ph), refused(s_px)], [s_ph]))

# Notes (eq:lib-note-numbers): a note is an inline block that holds
# anything, other notes and flow content included; notes are numbered in
# document order, a block's fields before its children.
def note(*items): return simple('footnote', 'note', 'endNote', *items)
def notes(name, src, *paths):
    register(src); rel(name, 'LibNotes', '(HOSTSTATE 0, %s)' % chars(src),
                        ' '.join('(NOTEAT %s)' % path(*p) for p in paths) if paths else 'eps')
WN1 = "[\\paragraph\\]Hi[\\note\\]a remark[\\endNote\\] there.[\\endParagraph\\]"
tree('lib-notes', WN1, doc(DOCF, [para(run('Hi'), note(run('a remark')), run(' there.'))]))
WN2 = ("[\\paragraph\\]x[\\note\\]see[\\note\\]deep[\\endNote. paragraph\\]more"
       "[\\endParagraph. endNote\\]y[\\endParagraph\\]")
tree('lib-notes-anything', WN2, doc(DOCF, [para(run('x'),
    note(run('see'), note(run('deep')), para(run('more'))), run('y'))]))
errors('lib-notes-anything-errors', WN2, [], [])
WN3 = ("[\\title: [\\T[\\note\\]t[\\endNote\\]\\]. paragraph\\]a[\\note\\]1[\\endNote\\]b"
       "[\\note\\]2[\\note\\]3[\\endNote. endNote. endParagraph\\]")
notes('lib-note-numbers', WN3, (FLD(0), INTO(1)), (INTO(1), INTO(1)), (INTO(1), INTO(3)), (INTO(1), INTO(3), INTO(1)))

# Cross-references (eq:lib-ref, eq:lib-numbering, eq:lib-resolve): ref: names
# a label, as an inline leaf; sections are numbered by position, figures and
# tables by counters of their own, in document order; a ref resolves to the
# first block with its label, or does not resolve. A table has a caption.
CONST.update({"#tab": 1020, "#nowhere": 1021})
extra_defs.append('def $const(1020) = STRV (%s)' % chars('tab'))
extra_defs.append('def $const(1021) = STRV (%s)' % chars('nowhere'))
def target(kind, nums, label, *steps):
    return '(TARGET "%s" (%s) %s %s)' % (kind, ' '.join(str(n) for n in nums) or 'eps', label, path(*steps))
def targets(name, src, *ts):
    register(src); rel(name, 'LibTargets', '(HOSTSTATE 0, %s)' % chars(src), ' '.join(ts) if ts else 'eps')
def resolved(steps, t): return '(RESOLVED %s %s)' % (path(*steps), t)
def unresolved(steps, label): return '(UNRESOLVED %s %s)' % (path(*steps), label)
def refs(name, src, *rs):
    register(src); rel(name, 'LibRefs', '(HOSTSTATE 0, %s)' % chars(src), ' '.join(rs) if rs else 'eps')
s_ref = S('ref:', C('#fig'))
WR1 = "[\\paragraph\\]See [\\ref: #fig\\].[\\endParagraph\\]"
tree('lib-ref', WR1, doc(DOCF, [para(run('See '), leafb(s_ref, st('ref', sym('fig'))), run('.'))]))
WR2 = "[\\paragraph\\]x[\\ref: nil\\][\\endParagraph\\]"
tree('lib-ref-refused', WR2, doc(DOCF, [para(run('x'), refused(S('ref:', C('nil'))))]))
WR3 = "[\\table. caption: [\\T\\]. label: #tab. row. cell\\]x[\\endCell. endRow. endTable\\]"
s_tcap, s_tlab = S('caption:', LIT(FIN('T'))), S('label:', C('#tab'))
tree('lib-table-caption', WR3, doc(DOCF, [sub(T(st('table', inline('T'), sym('tab')),
    [mut(s_tcap), mut(s_tlab), simple('row', 'row', 'endRow', cell(run('x')))],
    [S('table'), s_tcap, s_tlab, S('endTable')]))]))
WR4 = ("[\\section: [\\A\\]. figureWithCaption: [\\F\\]. endFigure. section: [\\B\\]. label: #intro. "
       "table. label: #tab. endTable. endSection. endSection. section: [\\C\\]. figureWithCaption: nil. label: #fig. "
       "endFigure. endSection\\]")
targets('lib-numbering', WR4,
        target('section', [1], NIL, INTO(0)),
        target('figure', [1], NIL, INTO(0), INTO(0)),
        target('section', [1, 1], sym('intro'), INTO(0), INTO(1)),
        target('table', [1], sym('tab'), INTO(0), INTO(1), INTO(1)),
        target('section', [2], NIL, INTO(1)),
        target('figure', [2], sym('fig'), INTO(1), INTO(0)))
WR5 = ("[\\section: [\\A\\]. label: #intro. paragraph\\]See [\\ref: #fig\\], [\\ref: #intro\\] and "
       "[\\ref: #nowhere\\].[\\endParagraph. figureWithCaption: nil. label: #fig. endFigure. endSection\\]")
refs('lib-refs', WR5,
     resolved((INTO(0), INTO(1), INTO(1)), target('figure', [1], sym('fig'), INTO(0), INTO(2))),
     resolved((INTO(0), INTO(1), INTO(3)), target('section', [1], sym('intro'), INTO(0))),
     unresolved((INTO(0), INTO(1), INTO(5)), sym('nowhere')))
WR6 = ("[\\paragraph\\][\\ref: #fig\\][\\endParagraph. figureWithCaption: nil. label: #fig. endFigure. "
       "figureWithCaption: nil. label: #fig. endFigure\\]")
refs('lib-refs-first-label', WR6,
     resolved((INTO(0), INTO(0)), target('figure', [1], sym('fig'), INTO(1))))
# A labelled amplet, flow or inline, is a target with no number; an
# unlabelled one is not (only a label can name it). A ref to one resolves to
# it, before it or after it.
WR7 = ("[\\section: [\\A\\]. amplet: aClosure label: #a1. amplet: aClosure. paragraph\\]See [\\ref: #a1\\] and "
       "[\\ref: #a2\\][\\amplet: aClosure label: #a2\\].[\\endParagraph. endSection\\]")
t_a1 = target('amplet', [], sym('a1'), INTO(0), INTO(0))
t_a2 = target('amplet', [], sym('a2'), INTO(0), INTO(2), INTO(4))
targets('lib-targets-amplet', WR7, target('section', [1], NIL, INTO(0)), t_a1, t_a2)
refs('lib-refs-amplet', WR7,
     resolved((INTO(0), INTO(2), INTO(1)), t_a1),
     resolved((INTO(0), INTO(2), INTO(3)), t_a2))

# Templates (eq:lib-lookup, eq:lib-send, eq:lib-construct): the fixture
# template overrides verbatim: to refuse 'forbidden' and send anything else
# to super, and adds the constructs greet:, which answers a greeting leaf,
# and fail:, which fails.
CONST.update({"'forbidden'": 1030})
extra_defs.append('def $const(1030) = STRV (%s)' % chars('forbidden'))

CONST.update({"'center'": 1080, "'left'": 1081, "'middle'": 1082, "#right": 1083})
for k, v in (("'center'", 'center'), ("'left'", 'left'), ("'middle'", 'middle'), ('#right', 'right')):
    extra_defs.append('def $const(%d) = STRV (%s)' % (CONST[k], chars(v)))
# A title with its alignment (title:aligned:); the alignment is left, center,
# or right, and the title is still set at most once.
WA = "[\\title: [\\A\\] aligned: 'center'. title: [\\B\\] aligned: 'left'. title: [\\C\\]\\]"
s_tac = S('title:aligned:', LIT(FIN('A')), C("'center'"))
s_tal = S('title:aligned:', LIT(FIN('B')), C("'left'"))
s_tc = S('title:', LIT(FIN('C')))
tree('lib-title-aligned', WA, doc((inline('A'), NIL, NIL, NIL), [mut(s_tac), refused(s_tal), refused(s_tc)], [s_tac],
                                  align=strv('center')))
WAb = "[\\title: [\\A\\] aligned: 'middle'. title: [\\A\\] aligned: #right\\]"
s_tam = S('title:aligned:', LIT(FIN('A')), C("'middle'"))
s_tar = S('title:aligned:', LIT(FIN('A')), C('#right'))
tree('lib-title-aligned-refused', WAb, doc((inline('A'), NIL, NIL, NIL), [refused(s_tam), mut(s_tar)], [s_tar],
                                           align=sym('right')))
# (No round trip: the fixture host prints a literal only as a send's sole argument.)
WT1 = "[\\verbatim: 'forbidden'\\]"
tree('lib-template-override', WT1, doc(DOCF, [refused(S('verbatim:', C("'forbidden'")))]))
WT2 = "[\\verbatim: 'x := 1'\\]"
s_vx = S('verbatim:', C("'x := 1'"))
tree('lib-template-super', WT2, doc(DOCF, [leafb(s_vx, st('verbatim', strv('x := 1')))]))
WT3 = "[\\greet: #intro\\]"
s_gi = S('greet:', C('#intro'))
tree('lib-template-construct', WT3, doc(DOCF, [leafb(s_gi, st('greeting', sym('intro')))]))
WT4 = "[\\greet: [\\Hi\\]\\]"
s_gh = S('greet:', LIT(FIN('Hi')))
tree('lib-template-construct-literal', WT4, doc(DOCF, [leafb(s_gh, st('greeting', inline('Hi')))]))
WT5 = "[\\fail: nil. list. greet: #intro. endList\\]"
s_gi2 = S('greet:', C('#intro'))
tree('lib-template-fail', WT5, doc(DOCF, [refused(S('fail:', C('nil'))),
    simple('list', 'list', 'endList', leafb(s_gi2, st('greeting', sym('intro'))))]))

# Citations (eq:lib-entries, eq:lib-cite, eq:lib-citations): entries open
# with a key at the document's top level and set their fields once (but
# author:); cite:, cite:page:, and citeAuthor: are inline leaves, not in a
# link's text; bibliography: names a bibliography. Citations resolve to the
# document's own entries first, then the bibliography's, and are numbered by
# first citation.
CONST.update({"#bracha07": 1031, "#ungar87": 1032, "'conference'": 1033, "'2007'": 1034,
              "'phd'": 1035, "'diploma'": 1036, "'12'": 1037, "'Bib'": 1038})
for k, v in (("#bracha07", 'bracha07'), ("#ungar87", 'ungar87'), ("'conference'", 'conference'),
             ("'2007'", '2007'), ("'phd'", 'phd'), ("'diploma'", 'diploma'), ("'12'", '12'), ("'Bib'", 'Bib')):
    extra_defs.append('def $const(%d) = STRV (%s)' % (CONST[k], chars(v)))
WC1 = ("[\\article: #bracha07. author: [\\Bracha\\]. title: [\\Newspeak\\]. venueKind: 'conference'. "
       "year: '2007'. title: [\\Again\\]. venueKind: 'diploma'. endArticle\\]")
s_art = S('article:', C('#bracha07')); s_au = S('author:', LIT(FIN('Bracha'))); s_ti = S('title:', LIT(FIN('Newspeak')))
s_vk = S('venueKind:', C("'conference'")); s_yr = S('year:', C("'2007'"))
s_ti2 = S('title:', LIT(FIN('Again'))); s_vk2 = S('venueKind:', C("'diploma'"))
tree('lib-entry', WC1, doc(DOCF, [sub(T(st('article', sym('bracha07'), inline('Newspeak'), NIL, strv('conference'),
        strv('2007'), NIL, NIL, NIL, NIL, NIL, NIL, inline('Bracha')),
    [mut(s_au), mut(s_ti), mut(s_vk), mut(s_yr), refused(s_ti2), refused(s_vk2)],
    [s_art, s_au, s_ti, s_vk, s_yr, S('endArticle')]))]))
WC2 = "[\\book: nil. thesis: #ungar87. degree: 'diploma'. degree: 'phd'. venue: [\\X\\]. endEntry\\]"
s_th = S('thesis:', C('#ungar87')); s_dd = S('degree:', C("'diploma'")); s_dp = S('degree:', C("'phd'"))
s_ven = S('venue:', LIT(FIN('X')))
tree('lib-entry-refusals', WC2, doc(DOCF, [refused(S('book:', C('nil'))),
    sub(T(st('thesis', sym('ungar87'), NIL, NIL, strv('phd'), NIL, NIL, NIL),
          [refused(s_dd), mut(s_dp), dnu(s_ven)], [s_th, s_dp, S('endEntry')]))]))
WC3 = ("[\\paragraph\\]See [\\cite: #bracha07\\], [\\cite: #bracha07 page: '12'\\] and "
       "[\\citeAuthor: #ungar87\\].[\\endParagraph. bibliography: 'Bib'\\]")
s_c1 = S('cite:', C('#bracha07')); s_c2 = S('cite:page:', C('#bracha07'), C("'12'")); s_ca = S('citeAuthor:', C('#ungar87'))
s_bib = S('bibliography:', C("'Bib'"))
tree('lib-cite', WC3, doc(DOCF, [para(run('See '), leafb(s_c1, st('cite', sym('bracha07'), NIL)), run(', '),
    leafb(s_c2, st('cite', sym('bracha07'), strv('12'))), run(' and '),
    leafb(s_ca, st('citeAuthor', sym('ungar87'))), run('.')),
    leafb(s_bib, st('bibliography', strv('Bib')))]))
WC4 = "[\\paragraph. link: 'http://x'\\]a[\\cite: #bracha07. endLink. endParagraph\\]"
s_lk = S('link:', C("'http://x'"))
tree('lib-cite-not-in-link', WC4, doc(DOCF, [para(sub(T(st('link', strv('http://x')), [run('a'), dnu(s_c1)],
    [s_lk, S('endLink')])))]))
def cited(steps, n, src, *esteps): return '(CITED %s %d (ENTRYREF %d %s))' % (path(*steps), n, src, path(*esteps))
def uncited(steps, key): return '(UNCITED %s %s)' % (path(*steps), key)
def eref(src, *esteps): return '(ENTRYREF %d %s)' % (src, path(*esteps))
def cites(name, src, bib, cs, refs):
    register(src); register(bib)
    rel(name, 'LibCites', '(HOSTSTATE 0, %s, %s)' % (chars(src), chars(bib)),
        '(%s, %s)' % (' '.join(cs) if cs else 'eps', ' '.join(refs) if refs else 'eps'))
WC5 = ("[\\paragraph\\][\\cite: #ungar87\\][\\cite: #bracha07\\][\\cite: #ungar87\\][\\cite: #nowhere\\]"
       "[\\endParagraph. article: #bracha07. endEntry\\]")
WB5 = "[\\book: #ungar87. endBook. article: #bracha07. endEntry\\]"
cites('lib-citations', WC5, WB5,
      [cited((INTO(0), INTO(0)), 1, 1, INTO(0)), cited((INTO(0), INTO(1)), 2, 0, INTO(1)),
       cited((INTO(0), INTO(2)), 1, 1, INTO(0)), uncited((INTO(0), INTO(3)), sym('nowhere'))],
      [eref(1, INTO(0)), eref(0, INTO(1))])
# Several entries cited at once, by a tuple of keys: a cite leaf holding the
# tuple, with no page; a page, an empty tuple, or a tuple with a non-key is
# refused. Each key resolves and is numbered in the tuple's order, at the
# citation's one path.
TUPS = {"{#bracha07. #ungar87}": ('bracha07', 'ungar87'), "{}": (),
        "{#bracha07. nil}": ('bracha07', None), "{#bracha07. #ungar87. #nowhere}": ('bracha07', 'ungar87', 'nowhere')}
def tupv(keys): return '(TUPV %s)' % seq(*[NIL if x is None else sym(x) for x in keys])
for n, (k, keys) in enumerate(TUPS.items()):
    CONST[k] = 1039 + n
    extra_defs.append('def $const(%d) = %s' % (CONST[k], tupv(keys)))
WC6 = ("[\\paragraph\\]See [\\cite: {#bracha07. #ungar87}\\][\\cite: {#bracha07. #ungar87} page: '12'\\]"
       "[\\cite: {}\\][\\cite: {#bracha07. nil}\\].[\\endParagraph\\]")
s_ct = S('cite:', C('{#bracha07. #ungar87}'))
tree('lib-cite-tuple', WC6, doc(DOCF, [para(run('See '),
    leafb(s_ct, st('cite', tupv(('bracha07', 'ungar87')), NIL)),
    refused(S('cite:page:', C('{#bracha07. #ungar87}'), C("'12'"))),
    refused(S('cite:', C('{}'))), refused(S('cite:', C('{#bracha07. nil}'))), run('.'))]))
WC7 = ("[\\paragraph\\][\\cite: #ungar87\\][\\cite: {#bracha07. #ungar87. #nowhere}\\]"
       "[\\endParagraph. article: #bracha07. endEntry\\]")
cites('lib-citations-tuple', WC7, WB5,
      [cited((INTO(0), INTO(0)), 1, 1, INTO(0)), cited((INTO(0), INTO(1)), 2, 0, INTO(1)),
       cited((INTO(0), INTO(1)), 1, 1, INTO(0)), uncited((INTO(0), INTO(1)), sym('nowhere'))],
      [eref(1, INTO(0)), eref(0, INTO(1))])

# Pages (eq:lib-entries): an article or a book has a page, set once, by
# page: (one page) or fromPage:to: (a range, a tuple of two); each page is a
# string or an integer.
CONST.update({"12": 1050, "'xv'": 1051, "'13'": 1052})
extra_defs.append('def $const(1050) = INTV 12')
extra_defs.append('def $const(1051) = STRV (%s)' % chars('xv'))
extra_defs.append('def $const(1052) = STRV (%s)' % chars('13'))
WP1 = ("[\\article: #bracha07. page: 12. page: '13'. fromPage: 12 to: 'xv'. endArticle. "
       "book: #ungar87. fromPage: 12 to: nil. fromPage: 12 to: 'xv'. page: '13'. endBook\\]")
s_bk = S('book:', C('#ungar87')); s_p12 = S('page:', C('12')); s_p13 = S('page:', C("'13'"))
s_fr = S('fromPage:to:', C('12'), C("'xv'")); s_frn = S('fromPage:to:', C('12'), C('nil'))
tree('lib-entry-pages', WP1, doc(DOCF, [
    sub(T(st('article', sym('bracha07'), NIL, NIL, NIL, NIL, NIL, NIL, '(INTV 12)', NIL, NIL, NIL),
          [mut(s_p12), refused(s_p13), refused(s_fr)], [s_art, s_p12, S('endArticle')])),
    sub(T(st('book', sym('ungar87'), NIL, NIL, NIL, '(TUPV ((INTV 12) %s))' % strv('xv'), NIL, NIL, NIL),
          [refused(s_frn), mut(s_fr), refused(s_p13)], [s_bk, s_fr, S('endBook')]))]))

# Notes and editors (eq:lib-entries): an entry's note is inline content, set
# once; an article's or a book's editor: adds an editor, as author: adds an
# author, to the tuple of its editors; a thesis has no editors.
WE1 = ("[\\book: #ungar87. editor: [\\Ungar\\]. note: [\\Reprinted\\]. editor: [\\Smith\\]. "
       "note: [\\Again\\]. endBook. thesis: #bracha07. note: [\\Reprinted\\]. editor: [\\Ungar\\]. endThesis\\]")
s_ed1 = S('editor:', LIT(FIN('Ungar'))); s_ed2 = S('editor:', LIT(FIN('Smith')))
s_nt = S('note:', LIT(FIN('Reprinted'))); s_nt2 = S('note:', LIT(FIN('Again')))
s_th2 = S('thesis:', C('#bracha07'))
tree('lib-entry-notes-editors', WE1, doc(DOCF, [
    sub(T(st('book', sym('ungar87'), NIL, NIL, NIL, NIL, NIL, inline('Reprinted'),
             '(TUPV (%s %s))' % (inline('Ungar'), inline('Smith'))),
          [mut(s_ed1), mut(s_nt), mut(s_ed2), refused(s_nt2)],
          [s_bk, s_ed1, s_nt, s_ed2, S('endBook')])),
    sub(T(st('thesis', sym('bracha07'), NIL, NIL, NIL, NIL, NIL, inline('Reprinted')),
          [mut(s_nt), dnu(s_ed1)], [s_th2, s_nt, S('endThesis')]))]))

rows.append('# Editing (Section 7).')
emph_all = simple('emph', 'emphasis', 'endEmphasis', run('all'))
E1 = "[\\paragraph\\]Hi [\\emphasis\\]all[\\endEmphasis. endParagraph\\]"
P_EMPH_END = GAPP(path(INTO(0), INTO(1)), 1)
O1 = "[\\paragraph\\]Hi [\\emphasis\\]all![\\endEmphasis. endParagraph\\]"
edit('edit-type', E1, REPLACE(P_EMPH_END, P_EMPH_END, TXTI('!')), edited(mark(O1, '[\\endEmphasis')), out=O1)
edit('edit-identity', E1, REPLACE(P_EMPH_END, P_EMPH_END), edited(E1))

# Enter between "Hi" and the space splits the paragraph; Backspace joins it.
O2 = "[\\paragraph\\]Hi[\\endParagraph. paragraph\\] [\\emphasis\\]all[\\endEmphasis. endParagraph\\]"
edit('edit-split', E1, SPLIT(INP(path(INTO(0)), 0, 2), 1), edited(mark(O2, ' [\\emphasis')), out=O2)
tree('edit-split-tree', O2, doc(DOCF, [para(run('Hi')), para(emph_all)]))
edit('edit-join', O2, REPLACE(GAPP(path(INTO(0)), 1), GAPP(path(INTO(1)), 0)), edited(mark(E1, ' [\\emphasis')))

# Toggling emphasis on, and off a range that is all of an emphasis.
O4 = "[\\paragraph\\][\\emphasis\\]Hi[\\endEmphasis\\] [\\emphasis\\]all[\\endEmphasis. endParagraph\\]"
edit('edit-style-apply', E1, STYLE(GAPP(path(INTO(0)), 0), INP(path(INTO(0)), 0, 2), 'emphasis'),
     edited(mark(O4, '[\\endEmphasis\\] ')), out=O4)
tree('edit-style-apply-tree', O4, doc(DOCF, [para(simple('emph', 'emphasis', 'endEmphasis', run('Hi')), run(' '), emph_all)]))
O5 = "[\\paragraph\\]Hi all[\\endParagraph\\]"
edit('edit-style-remove', E1, STYLE(GAPP(path(INTO(0), INTO(1)), 0), P_EMPH_END, 'emphasis'),
     edited(mark(O5, '[\\endParagraph')), out=O5)
tree('edit-style-remove-tree', O5, doc(DOCF, [para(run('Hi all'))]))

O4u = "[\\paragraph\\][\\underline\\]Hi[\\endUnderline\\] [\\emphasis\\]all[\\endEmphasis. endParagraph\\]"
edit('edit-style-underline', E1, STYLE(GAPP(path(INTO(0)), 0), INP(path(INTO(0)), 0, 2), 'underline'),
     edited(mark(O4u, '[\\endUnderline\\] ')), out=O4u)
tree('edit-style-underline-tree', O4u, doc(DOCF, [para(simple('underline', 'underline', 'endUnderline', run('Hi')), run(' '), emph_all)]))

# Styles with a value (eq:edit-vstyle): applied, replaced over all or part
# of a block of the style, removed by the same value, and unstyle.
def size(step): return S('size:', C('#' + step))
SZ0 = "[\\paragraph\\]Hello world[\\endParagraph\\]"
SZ1 = "[\\paragraph\\]Hello [\\size: #large\\]world[\\endSize\\][\\endParagraph\\]"
SZ2 = "[\\paragraph\\]Hello [\\size: #large\\]world[\\endSize. endParagraph\\]"
SZ3 = "[\\paragraph\\]Hello [\\size: #xLarge\\]world[\\endSize. endParagraph\\]"
P_SZ0, P_SZ1 = GAPP(path(INTO(0), INTO(1)), 0), GAPP(path(INTO(0), INTO(1)), 1)
edit('edit-vstyle-apply', SZ0, VSTYLE(INP(path(INTO(0)), 0, 6), GAPP(path(INTO(0)), 1), size('large')),
     edited(mark(SZ1, '[\\endSize')), out=SZ1)
tree('edit-vstyle-apply-tree', SZ1, doc(DOCF, [para(run('Hello '),
    sub(T(st('size:', strv('large')), [run('world')], [size('large'), S('endSize')])))]))
O_SZr = "[\\paragraph\\]Hello [\\size: #small\\]world[\\endSize\\][\\endParagraph\\]"
edit('edit-vstyle-replace', SZ2, VSTYLE(P_SZ0, P_SZ1, size('small')),
     edited(mark(O_SZr, '[\\endSize')), out=O_SZr)
O_SZp = "[\\paragraph\\]Hello [\\size: #small\\]wor[\\endSize. size: #large\\]ld[\\endSize. endParagraph\\]"
edit('edit-vstyle-replace-part', SZ2, VSTYLE(P_SZ0, INP(path(INTO(0), INTO(1)), 0, 3), size('small')),
     edited(mark(O_SZp, '[\\endSize. size:')), out=O_SZp)
tree('edit-vstyle-replace-part-tree', O_SZp, doc(DOCF, [para(run('Hello '),
    sub(T(st('size:', strv('small')), [run('wor')], [size('small'), S('endSize')])),
    sub(T(st('size:', strv('large')), [run('ld')], [size('large'), S('endSize')])))]))
edit('edit-vstyle-remove', SZ2, VSTYLE(P_SZ0, P_SZ1, size('large')),
     edited(mark(SZ0, '[\\endParagraph')))
edit('edit-unstyle', SZ3, UNSTYLE(P_SZ0, P_SZ1, 'size:'),
     edited(mark(SZ0, '[\\endParagraph')))
edit('edit-unstyle-plain', SZ0, UNSTYLE(INP(path(INTO(0)), 0, 6), GAPP(path(INTO(0)), 1), 'size:'),
     edited(SZ0))

# Deleting all of an emphasis removes it rather than leaving it empty.
O6 = "[\\paragraph\\]Hi [\\endParagraph\\]"
edit('edit-delete-tidy', E1, REPLACE(GAPP(path(INTO(0), INTO(1)), 0), P_EMPH_END), edited(mark(O6, '[\\endParagraph')), out=O6)
tree('edit-delete-tidy-tree', O6, doc(DOCF, [para(run('Hi'))]))

# Deleting across two paragraphs joins them.
E7 = "[\\paragraph\\]ab[\\endParagraph\\]\n[\\paragraph\\]cd[\\endParagraph\\]"
O7 = "[\\paragraph\\]ad[\\endParagraph\\]"
edit('edit-delete-join', E7, REPLACE(INP(path(INTO(0)), 0, 1), INP(path(INTO(1)), 0, 1)), edited(mark(O7, 'd[')), out=O7)

# Typing over a selection that leaves an emphasis keeps its first half.
E8 = "[\\paragraph\\]a [\\emphasis\\]bc[\\endEmphasis\\] d[\\endParagraph\\]"
O8 = "[\\paragraph\\]a [\\emphasis\\]bX[\\endEmphasis\\]d[\\endParagraph\\]"
edit('edit-replace-across', E8, REPLACE(INP(path(INTO(0), INTO(1)), 0, 1), INP(path(INTO(0)), 2, 1), TXTI('X')),
     edited(mark(O8, '[\\endEmphasis')), out=O8)

# Inserting a paragraph's template after the last block.
E9 = "[\\paragraph\\]ab[\\endParagraph\\]"
O9 = E9 + "[\\paragraph. endParagraph\\]"
edit('edit-insert-block', E9, REPLACE(GAPP(path(), 1), GAPP(path(), 1), NEWS('paragraph'), NEWS('endParagraph')),
     edited(mark(O9)), out=O9)
tree('edit-insert-block-tree', O9, doc(DOCF, [para(run('ab')), para()]))

# Enter at the start of an emphasis: an empty paragraph, no empty emphasis.
E20 = "[\\paragraph. emphasis\\]abc[\\endEmphasis. endParagraph\\]"
O20 = "[\\paragraph\\][\\endParagraph. paragraph. emphasis\\]abc[\\endEmphasis. endParagraph\\]"
edit('edit-split-tidy', E20, SPLIT(GAPP(path(INTO(0), INTO(0)), 0), 1), edited(mark(O20, 'abc')), out=O20)
tree('edit-split-tidy-tree', O20, doc(DOCF, [para(), para(simple('emph', 'emphasis', 'endEmphasis', run('abc')))]))

# A title edited in place; a template's title edited in its method's source.
E10 = "[\\title: [\\Hamlet\\]\\][\\paragraph\\]x[\\endParagraph\\]"
O10 = "[\\title: [\\Ham-let\\]\\][\\paragraph\\]x[\\endParagraph\\]"
edit('edit-title', E10, REPLACE(INP(path(FLD(0)), 0, 3), INP(path(FLD(0)), 0, 3), TXTI('-')), edited(mark(O10, 'let')), out=O10)
E11 = "[\\title: standardTitle\\]"
edit('edit-template', E11, REPLACE(INP(path(FLD(0)), 0, 4), INP(path(FLD(0)), 0, 4), TXTI('Great ')),
     edited(mark("standardTitle = ( ^[\\The Great Play\\] )", 'Play'), 'Templates'), templates=True)
edit('edit-detach-template', E11, '(DETACH (eps) 0)', edited("[\\title: [\\The Play\\]\\]"), templates=True,
     out="[\\title: [\\The Play\\]\\]")

# Computed text: a computed string is offered detach; detaching writes it.
E12 = "[\\title: actTitle\\]"
edit('edit-string-computed', E12, '(SETSTRING (eps) 0 (%s))' % chars('Act II'),
     refusedE('(OFFERDETACH (eps) 0)', 'GIVEUP'))
edit('edit-detach', E12, '(DETACH (eps) 0)', edited("[\\title: 'Act I'\\]"), out="[\\title: 'Act I'\\]")
E14 = "[\\codeBlock: 'x := 1'\\]"
edit('edit-string', E14, '(SETSTRING (%s) 0 (%s))' % (INTO(0), chars('y := 2')),
     edited("[\\codeBlock: 'y := 2'\\]"), out="[\\codeBlock: 'y := 2'\\]")
# A link's target is its field: setting the string changes it.
edit('edit-link-target', W10, '(SETSTRING (%s) 0 (%s))' % (path(INTO(0), INTO(1))[1:-1], chars('http://y')),
     edited("[\\paragraph\\]See [\\link: 'http://y'\\]the [\\emphasis\\]site[\\endEmphasis. endLink\\] now.[\\endParagraph\\]"),
     out="[\\paragraph\\]See [\\link: 'http://y'\\]the [\\emphasis\\]site[\\endEmphasis. endLink\\] now.[\\endParagraph\\]")
E16 = "[\\title: scratchTitle\\]"
edit('edit-computed-tree', E16, REPLACE(INP(path(FLD(0)), 0, 1), INP(path(FLD(0)), 0, 1), TXTI('x')),
     refusedE('GIVEUP'))

# Styling across the end of an emphasis closes it and opens it again inside.
O8s = ("[\\paragraph\\]a [\\emphasis\\]b[\\endEmphasis. strong. emphasis\\]c[\\endEmphasis\\] "
       "[\\endStrong\\]d[\\endParagraph\\]")
edit('edit-style-across', E8, STYLE(INP(path(INTO(0), INTO(1)), 0, 1), INP(path(INTO(0)), 2, 1), 'strong'),
     edited(mark(O8s, '[\\endStrong')), out=O8s)
tree('edit-style-across-tree', O8s, doc(DOCF, [para(run('a '), simple('emph', 'emphasis', 'endEmphasis', run('b')),
     simple('strong', 'strong', 'endStrong', simple('emph', 'emphasis', 'endEmphasis', run('c')), run(' ')), run('d'))]))

# Text next to an escape: the contents are written again with every escape.
E15 = "[\\paragraph\\]a\\[b[\\endParagraph\\]"
O15 = "[\\paragraph\\]a\\\\\\[b[\\endParagraph\\]"
edit('edit-escape', E15, REPLACE(INP(path(INTO(0)), 0, 1), INP(path(INTO(0)), 0, 1), TXTI('\\')), edited(mark(O15, '\\[b')), out=O15)
tree('edit-escape-tree', O15, doc(DOCF, [para(run('a\\[b'))]))
# The same with the escape to the left of the edit.
O15L = "[\\paragraph\\]a\\[!b[\\endParagraph\\]"
edit('edit-escape-left', E15, REPLACE(INP(path(INTO(0)), 0, 2), INP(path(INTO(0)), 0, 2), TXTI('!')), edited(mark(O15L, 'b[')), out=O15L)

# A mutating message between two paragraphs is kept, so they do not join.
E17 = "[\\paragraph\\]ab[\\endParagraph. title: [\\T\\]. paragraph\\]cd[\\endParagraph\\]"
O17 = "[\\paragraph\\]a[\\endParagraph. title: [\\T\\]. paragraph\\]d[\\endParagraph\\]"
edit('edit-delete-keeps-title', E17, REPLACE(INP(path(INTO(0)), 0, 1), INP(path(INTO(2)), 0, 1)), edited(mark(O17, '[\\endParagraph. title')), out=O17)

# The examples of Section 7, checked: anchors, located text, cut
# brackets, the keys, and templates.
def anchor(name, src, pt, expected):
    register(src); rel(name, 'LibAnchor', '(%s, %s)' % (chars(src), pt), expected)
def isPoint(name, src, pt, expected):
    register(src); rel(name, 'LibIsPoint', '(%s, %s)' % (chars(src), pt), expected)
def loc(name, src, st, j, ranges):
    register(src); rel(name, 'LibLoc', '(%s, %s, %d)' % (chars(src), st, j),
                       seq(*['(RNG %d %d)' % r for r in ranges]))
def key(name, relation, src, args, expected, truth='true'):
    register(src); rel(name, relation, '(%s, %s)' % (chars(src), args), expected, truth)

P_PARA_START = GAPP(path(INTO(0)), 0)
P_HI = INP(path(INTO(0)), 0, 2)
anchor('ex-anchor-in', E1, P_HI, 'TXT 1 2')
anchor('ex-anchor-first-gap', E1, P_PARA_START, 'TXT 1 0')
anchor('ex-anchor-emph-start', E1, GAPP(path(INTO(0), INTO(1)), 0), 'TXT 2 0')
anchor('ex-anchor-emph-end', E1, P_EMPH_END, 'TXT 2 3')
anchor('ex-anchor-after-emph', E1, GAPP(path(INTO(0)), 2), 'CUT 2 1')
anchor('ex-anchor-end', E1, GAPP(path(), 1), 'ENDA')
isPoint('ex-point-in', E1, P_HI, 'true')
isPoint('ex-point-in-end', E1, INP(path(INTO(0)), 0, 3), 'false')
isPoint('ex-point-gap-last', E1, GAPP(path(INTO(0)), 2), 'true')
isPoint('ex-point-gap-past', E1, GAPP(path(INTO(0)), 3), 'false')

# Located text: white space collapses, an escape is one character.
EL = "[\\paragraph\\]  a \\[  b [\\endParagraph\\]"
loc('ex-loc', EL, path(INTO(0)), 0, [(2, 3), (3, 4), (4, 5), (5, 7), (7, 8)])
anchor('ex-loc-anchor', EL, INP(path(INTO(0)), 0, 3), 'TXT 1 5')
anchor('ex-loc-anchor-b', EL, INP(path(INTO(0)), 0, 4), 'TXT 1 7')
OL = "[\\paragraph\\]  a \\[x  b [\\endParagraph\\]"
edit('ex-loc-type', EL, REPLACE(INP(path(INTO(0)), 0, 3), INP(path(INTO(0)), 0, 3), TXTI('x')), edited(mark(OL, '  b')), out=OL)
tree('ex-loc-type-tree', OL, doc(DOCF, [para(run('a [x b'))]))

# A bracket cut by an anchor is printed again as two.
EC = "[\\paragraph\\]ab[\\endParagraph. paragraph\\]cd[\\endParagraph\\]"
anchor('ex-cut-anchor', EC, GAPP(path(), 1), 'CUT 1 1')
PARA_T = (NEWS('paragraph'), NEWS('endParagraph'))
key('ex-insert', 'LibInsert', EC, '%s, "paragraph"' % ex(GAPP(path(), 1)),
    REPLACE(GAPP(path(), 1), GAPP(path(), 1), NEWS('paragraph'), after=[NEWS('endParagraph')]))
OC = "[\\paragraph\\]ab[\\endParagraph\\][\\paragraph. endParagraph\\][\\paragraph\\]cd[\\endParagraph\\]"
edit('ex-cut', EC, REPLACE(GAPP(path(), 1), GAPP(path(), 1), *PARA_T), edited(mark(OC, '[\\paragraph\\]cd')), out=OC)
tree('ex-cut-tree', OC, doc(DOCF, [para(run('ab')), para(), para(run('cd'))]))
key('ex-insertable', 'LibInsertable', EC, '%s, "paragraph"' % GAPP(path(), 1), 'true')
key('ex-insertable-row', 'LibInsertable', EC, '%s, "row"' % GAPP(path(), 1), 'false')
key('ex-insertable-emph', 'LibInsertable', EC, '%s, "emphasis"' % GAPP(path(INTO(0)), 0), 'true')
key('ex-insertable-para', 'LibInsertable', EC, '%s, "paragraph"' % GAPP(path(INTO(0)), 0), 'false')
key('ex-insert-table', 'LibInsert', EC, '%s, "table"' % ex(GAPP(path(), 1)),
    REPLACE(GAPP(path(), 1), GAPP(path(), 1), *[NEWS(x) for x in ('table', 'row', 'cell')],
            after=[NEWS(x) for x in ('endCell', 'endRow', 'endTable')]))

# The keys: Backspace and Enter are the edits of the examples above.
key('ex-backspace', 'LibBackspace', O2, '%s, 1' % path(), REPLACE(GAPP(path(INTO(0)), 1), GAPP(path(INTO(1)), 0)))
key('ex-enter', 'LibEnter', E1, ex(P_HI), SPLIT(P_HI, 1))
key('ex-enter-emph', 'LibEnter', E1, ex(INP(path(INTO(0), INTO(1)), 0, 1)), SPLIT(INP(path(INTO(0), INTO(1)), 0, 1), 1))
# In a list item, Enter splits the item, making a new one.
EL = "[\\list. item. paragraph\\]ab[\\endParagraph. endItem. endList\\]"
P_ITEM = INP(path(INTO(0), INTO(0), INTO(0)), 0, 1)
OL = "[\\list. item. paragraph\\]a[\\endParagraph. endItem. item. paragraph\\]b[\\endParagraph. endItem. endList\\]"
key('ex-enter-item', 'LibEnter', EL, ex(P_ITEM), SPLIT(P_ITEM, 2))
edit('edit-enter-item', EL, SPLIT(P_ITEM, 2), edited(mark(OL, 'b[\\endParagraph')), out=OL)

# Typing after a leaf (a newline: only a creating message) writes after it.
NL = "[\\paragraph\\]a[\\newline\\]b[\\endParagraph\\]"
P_NL = GAPP(path(INTO(0)), 2)
ONL = "[\\paragraph\\]a[\\newline\\]Qb[\\endParagraph\\]"
edit('edit-after-leaf', NL, REPLACE(P_NL, P_NL, TXTI('Q')), edited(mark(ONL, 'b[')), out=ONL)

# Deleting a leaf whole: an amplet between paragraphs, a newline in one.
AB = "[\\paragraph\\]a[\\endParagraph\\][\\amplet: aClosure\\][\\paragraph\\]b[\\endParagraph\\]"
OAB = "[\\paragraph\\]a[\\endParagraph\\][\\paragraph\\]b[\\endParagraph\\]"
edit('edit-delete-amplet', AB, REPLACE(GAPP(path(), 1), GAPP(path(), 2)), edited(mark(OAB, '[\\paragraph\\]b')), out=OAB)
ONL2 = "[\\paragraph\\]ab[\\endParagraph\\]"
edit('edit-delete-newline', NL, REPLACE(GAPP(path(INTO(0)), 1), GAPP(path(INTO(0)), 2)), edited(mark(ONL2, 'b')), out=ONL2)

anchor('ex-anchor-before-emph', E1, GAPP(path(INTO(0)), 1), 'TXT 1 3')
# Enter inside the emphasis splits the paragraph, closing the emphasis.
OS = "[\\paragraph\\]Hi [\\emphasis\\]a[\\endEmphasis. endParagraph. paragraph. emphasis\\]ll[\\endEmphasis. endParagraph\\]"
edit('ex-split-emph', E1, SPLIT(INP(path(INTO(0), INTO(1)), 0, 1), 1), edited(mark(OS, 'll[')), out=OS)
# An edit that writes nothing keeps an empty emphasis the source has.
EE = "[\\paragraph\\]a[\\emphasis. endEmphasis\\]b[\\endParagraph\\]"
edit('edit-identity-empty', EE, REPLACE(GAPP(path(INTO(0), INTO(1)), 0), GAPP(path(INTO(0), INTO(1)), 0)), edited(EE))

# Carets (Section 7.4): a caret is a point and an anchor; after an edit it
# goes where the written text ends.
def place(name, src, a, expected):
    register(src); rel(name, 'LibPlace', '(%s, %s)' % (chars(src), a), expected)
def caretOK(name, src, ca, expected):
    register(src); rel(name, 'LibCaretOK', '(%s, %s)' % (chars(src), ca), expected)
def editCaret(name, src, op, out, pi, expected):
    register(src); register(out)
    rel(name, 'LibEditCaret', '(%s, %s, %s)' % (chars(src), op, pi), expected)

# Typing a space at the end of a paragraph: the space is trimmed, so the
# caret's anchor lies after it, past its point's.
EH = "[\\paragraph\\]Hello[\\endParagraph\\]"
OH = "[\\paragraph\\]Hello [\\endParagraph\\]"
P_HELLO_END = GAPP(path(INTO(0)), 1)
edit('caret-space', EH, REPLACE(P_HELLO_END, P_HELLO_END, TXTI(' ')), edited(mark(OH, '[\\endParagraph')), out=OH)
editCaret('caret-space-caret', EH, REPLACE(P_HELLO_END, P_HELLO_END, TXTI(' ')), OH, path(),
          AT(P_HELLO_END, 'TXT 1 6'))
# So the next character goes after the space; at the point's own anchor it
# would go before it.
OHW = "[\\paragraph\\]Hello w[\\endParagraph\\]"
edit('caret-after-space', OH, REPLACE(AT(P_HELLO_END, 'TXT 1 6'), AT(P_HELLO_END, 'TXT 1 6'), TXTI('w')),
     edited(mark(OHW, '[\\endParagraph')), out=OHW)
OHX = "[\\paragraph\\]Hellow [\\endParagraph\\]"
edit('caret-exact-trims', OH, REPLACE(P_HELLO_END, P_HELLO_END, TXTI('w')), edited(mark(OHX, ' [')), out=OHX)
caretOK('caret-ok-slack', OH, AT(P_HELLO_END, 'TXT 1 6'), 'true')
caretOK('caret-ok-shown', OH, AT(INP(path(INTO(0)), 0, 1), 'TXT 1 2'), 'false')
caretOK('caret-ok-cut', E1, AT(GAPP(path(INTO(0)), 2), 'CUT 2 1'), 'false')

# A second space collapses into the first: the caret stays before the b.
EA = "[\\paragraph\\]a b[\\endParagraph\\]"
OA = "[\\paragraph\\]a  b[\\endParagraph\\]"
editCaret('caret-collapsed', EA, REPLACE(INP(path(INTO(0)), 0, 2), INP(path(INTO(0)), 0, 2), TXTI(' ')), OA, path(),
          AT(INP(path(INTO(0)), 0, 2), 'TXT 1 3'))

# Enter: the caret starts the new paragraph, whose leading space is trimmed.
editCaret('caret-enter', E1, SPLIT(INP(path(INTO(0)), 0, 2), 1), O2, path(), AT(GAPP(path(INTO(1)), 0), 'TXT 2 0'))
# Deleting all of an emphasis: the opener and closer cancel across the
# caret, which stays where the emphasis was.
editCaret('caret-delete-emph', E1, REPLACE(GAPP(path(INTO(0), INTO(1)), 0), P_EMPH_END), O6, path(),
          AT(GAPP(path(INTO(0)), 1), 'TXT 1 3'))
# A template puts the caret inside the new block; the bracket is split there.
OCT = "[\\paragraph\\]ab[\\endParagraph\\][\\paragraph\\][\\endParagraph\\][\\paragraph\\]cd[\\endParagraph\\]"
CT = REPLACE(GAPP(path(), 1), GAPP(path(), 1), NEWS('paragraph'), after=[NEWS('endParagraph')])
edit('caret-template', EC, CT, edited(mark(OCT, '[\\endParagraph\\][\\paragraph\\]cd')), out=OCT)
editCaret('caret-template-caret', EC, CT, OCT, path(), AT(GAPP(path(INTO(1)), 0), 'TXT 3 0'))
tree('caret-template-tree', OCT, doc(DOCF, [para(run('ab')), para(), para(run('cd'))]))
# In a title: the caret is placed in the literal, below the field's path.
editCaret('caret-title', E10, REPLACE(INP(path(FLD(0)), 0, 3), INP(path(FLD(0)), 0, 3), TXTI('-')), O10, path(FLD(0)),
          AT(INP(path(FLD(0)), 0, 4), 'TXT 0 4'))

# An escape is one character of the contents: the caret after the '!'
# typed beside an escaped bracket is at offset 3 of them, not 4.
editCaret('caret-escape', E15, REPLACE(INP(path(INTO(0)), 0, 2), INP(path(INTO(0)), 0, 2), TXTI('!')), O15L, path(),
          AT(INP(path(INTO(0)), 0, 3), 'TXT 1 3'))

# Placing anchors: after the last statement, in dropped white space, and in
# white space that trimming removed.
EP = "[\\paragraph\\]ab[\\endParagraph\\]"
place('caret-place-end', EP, 'ENDA', GAPP(path(), 1))
ED = "[\\paragraph\\]a[\\endParagraph\\]  [\\paragraph\\]b[\\endParagraph\\]"
place('caret-place-dropped', ED, 'TXT 2 1', GAPP(path(), 1))
ET = "[\\paragraph\\] there[\\endParagraph\\]"
place('caret-place-lead', ET, 'TXT 1 1', GAPP(path(INTO(0)), 0))
place('caret-place-in', ET, 'TXT 1 2', INP(path(INTO(0)), 0, 1))

# ---- The view (Section 7.11): keys, typed spaces, and the edits it makes.
CONST.update({"tick": 901, "fragile": 902})
def viewed(src):
    assert src.count(CARET) <= 1
    pos = 'SAMECARET' if CARET not in src else '(CARETAT %d)' % src.index(CARET)
    return 'VIEWED (%s) %s' % (chars(plain(src)), pos)
KEPT = 'VIEWKEPT'
def KTYPE(u): return '(KTYPE (%s))' % chars(u)
def KSTYLE(x): return '(KSTYLE "%s")' % x
def view(name, doc, p, q, key, result, templates=False, out=None):
    register(doc)
    if out is not None: register(plain(out))
    rel(name, 'ViewKey', '(%s, "doc", HOSTSTATE 0, STATE "doc" (NILV NILV NILV NILV NILV), %s, %s, %s)'
        % (image(doc, templates), ex(p), ex(q), key), result)
def view1(name, doc, p, key, result, **kw): view(name, doc, p, p, key, result, **kw)

P0 = path(INTO(0))
VB1 = "[\\paragraph\\]H [\\emphasis\\]all[\\endEmphasis. endParagraph\\]"
view1('view-backspace-char', E1, INP(P0, 0, 2), 'KBACKSPACE', viewed(mark(VB1, ' [\\emphasis')), out=VB1)
VB2 = "[\\paragraph\\]Hi[\\emphasis\\]all[\\endEmphasis. endParagraph\\]"
view1('view-backspace-run-end', E1, GAPP(P0, 1), 'KBACKSPACE', viewed(mark(VB2, '[\\emphasis')), out=VB2)
view1('view-backspace-inline-start', E1, GAPP(path(INTO(0), INTO(1)), 0), 'KBACKSPACE',
      viewed(mark(VB2, '[\\emphasis')), out=VB2)
view1('view-backspace-doc-start', E1, GAPP(P0, 0), 'KBACKSPACE', KEPT)
view1('view-backspace-field-start', E10, GAPP(path(FLD(0)), 0), 'KBACKSPACE', KEPT)
view1('view-delete-char', E1, INP(P0, 0, 1), 'KDELETE', viewed(mark(VB1, ' [\\emphasis')), out=VB1)
VD2 = "[\\paragraph\\]i [\\emphasis\\]all[\\endEmphasis. endParagraph\\]"
view1('view-delete-start', E1, GAPP(P0, 0), 'KDELETE', viewed(mark(VD2, 'i [')), out=VD2)
view('view-enter-selection', E1, INP(P0, 0, 1), INP(P0, 0, 2), 'KENTER', viewed(mark(VB1, ' [\\emphasis')), out=VB1)
view1('view-enter', E1, INP(P0, 0, 2), 'KENTER', viewed(mark(O2, ' [\\emphasis')), out=O2)
VN = "[\\paragraph\\]Hi[\\newline\\] [\\emphasis\\]all[\\endEmphasis. endParagraph\\]"
view1('view-newline', E1, INP(P0, 0, 2), 'KNEWLINE', viewed(mark(VN, ' [\\emphasis')), out=VN)
VT = "[\\paragraph\\]HX [\\emphasis\\]all[\\endEmphasis. endParagraph\\]"
view('view-type-over', E1, INP(P0, 0, 1), INP(P0, 0, 2), KTYPE('X'), viewed(mark(VT, ' [\\emphasis')), out=VT)
VS1 = "[\\paragraph\\]H i [\\emphasis\\]all[\\endEmphasis. endParagraph\\]"
view1('view-space-plain', E1, INP(P0, 0, 1), KTYPE(' '), viewed(mark(VS1, 'i [')), out=VS1)
VS2 = "[\\paragraph\\]Hi  [\\emphasis\\]all[\\endEmphasis. endParagraph\\]"
view1('view-space-kept', E1, INP(P0, 0, 2), KTYPE(' '), viewed(mark(VS2, ' [\\emphasis')), out=VS2)
VS3 = "[\\paragraph\\]H  Xi [\\emphasis\\]all[\\endEmphasis. endParagraph\\]"
view1('view-spaces-typed', E1, INP(P0, 0, 1), KTYPE('  X'), viewed(mark(VS3, 'i [')), out=VS3)
# The no-break space typed before a space turns back into a space once text
# is typed after it (eq:view-spaces-back); after a space it stays.
VSR = "[\\paragraph\\]Hi X [\\emphasis\\]all[\\endEmphasis. endParagraph\\]"
view1('view-space-reverted', VS2, INP(P0, 0, 3), KTYPE('X'), viewed(mark(VSR, ' [\\emphasis')), out=VSR)
VSA0 = "[\\paragraph\\]H  i [\\emphasis\\]all[\\endEmphasis. endParagraph\\]"
VSA = "[\\paragraph\\]H  Xi [\\emphasis\\]all[\\endEmphasis. endParagraph\\]"
view1('view-space-after-space', VSA0, INP(P0, 0, 3), KTYPE('X'), viewed(mark(VSA, 'i [')), out=VSA)
# A space typed where its run ends is a no-break space (eq:view-spaces-next):
# at the end of an emphasis, and after the full stop that ends a paragraph.
VRE = "[\\paragraph\\]Hi [\\emphasis\\]all [\\endEmphasis. endParagraph\\]"
view1('view-space-run-end', E1, GAPP(path(INTO(0), INTO(1)), 1), KTYPE(' '),
      viewed(mark(VRE, '[\\endEmphasis')), out=VRE)
EPE = "[\\paragraph\\]Hi.[\\endParagraph\\]"
VPE = "[\\paragraph\\]Hi. [\\endParagraph\\]"
view1('view-space-paragraph-end', EPE, GAPP(P0, 1), KTYPE(' '), viewed(mark(VPE, '[\\endParagraph')), out=VPE)
view1('view-style-collapsed', E1, INP(P0, 0, 1), KSTYLE('underline'), KEPT)
view('view-style-unknown', E1, GAPP(P0, 0), INP(P0, 0, 2), KSTYLE('frobnicate'), KEPT)
def KVSTYLE(sigma): return '(KVSTYLE %s)' % sigma
def KUNSTYLE(x): return '(KUNSTYLE "%s")' % x
view('view-vstyle', SZ0, INP(P0, 0, 6), GAPP(P0, 1), KVSTYLE(size('large')), viewed(mark(SZ1, '[\\endSize')), out=SZ1)
view1('view-unstyle-collapsed', SZ2, INP(path(INTO(0), INTO(1)), 0, 2), KUNSTYLE('size:'), KEPT)
view('view-style', E1, GAPP(P0, 0), INP(P0, 0, 2), KSTYLE('underline'), viewed(mark(O4u, '[\\endUnderline\\] ')), out=O4u)

EB = "[\\paragraph\\]a [\\emphasis\\]bc[\\endEmphasis\\]d[\\endParagraph\\]"
VBI = "[\\paragraph\\]a [\\emphasis\\]b[\\endEmphasis\\]d[\\endParagraph\\]"
view1('view-backspace-into', EB, GAPP(P0, 2), 'KBACKSPACE', viewed(mark(VBI, '[\\endEmphasis')), out=VBI)
VDI = "[\\paragraph\\]a [\\emphasis\\]bc[\\endEmphasis\\][\\endParagraph\\]"
view1('view-delete-inline-end', EB, GAPP(path(INTO(0), INTO(1)), 1), 'KDELETE',
      viewed(mark(VDI, '[\\endParagraph')), out=VDI)
EL = "[\\paragraph\\]a[\\amplet: aClosure\\]b[\\endParagraph\\]"
VL = "[\\paragraph\\]ab[\\endParagraph\\]"
view1('view-backspace-leaf', EL, GAPP(P0, 2), 'KBACKSPACE', viewed(mark(VL, 'b[')), out=VL)
view1('view-delete-leaf', EL, GAPP(P0, 1), 'KDELETE', viewed(mark(VL, 'b[')), out=VL)
EA = "[\\paragraph\\]a[\\endParagraph\\][\\amplet: aClosure\\][\\paragraph\\]b[\\endParagraph\\]"
VA = "[\\paragraph\\]a[\\endParagraph\\][\\paragraph\\]b[\\endParagraph\\]"
view1('view-backspace-leaf-block', EA, GAPP(path(INTO(2)), 0), 'KBACKSPACE',
      viewed(mark(VA, '[\\paragraph\\]b')), out=VA)
view1('view-delete-leaf-block', EA, GAPP(P0, 1), 'KDELETE', viewed(mark(VA, '[\\paragraph\\]b')), out=VA)
VJ = "[\\paragraph\\]abcd[\\endParagraph\\]"
view1('view-backspace-join', E7, GAPP(path(INTO(1)), 0), 'KBACKSPACE', viewed(mark(VJ, 'cd')), out=VJ)
view1('view-delete-join', E7, GAPP(P0, 1), 'KDELETE', viewed(mark(VJ, 'cd')), out=VJ)
view1('view-template-elsewhere', E11, INP(path(FLD(0)), 0, 4), KTYPE('Great '), KEPT, templates=True)
EF = "[\\paragraph\\]a[\\amplet: tick\\][\\amplet: fragile\\]b[\\endParagraph\\]"
view1('view-raises', EF, GAPP(P0, 2), 'KBACKSPACE', KEPT,
      out="[\\paragraph\\]a[\\amplet: fragile\\]b[\\endParagraph\\]")

# Refusals with nothing to offer.
edit('edit-two-trees', E10, REPLACE(INP(path(FLD(0)), 0, 1), GAPP(path(), 1)), refusedE('GIVEUP'))
edit('edit-split-unclosed', "[\\paragraph\\]abc", SPLIT(INP(path(INTO(0)), 0, 1), 1), refusedE('GIVEUP'))
edit('edit-style-flow', E7, STYLE(INP(path(INTO(0)), 0, 1), INP(path(INTO(1)), 0, 1), 'emphasis'),
     refusedE('GIVEUP'))

# The labels of the labelled-amplet cases (lib-amplet-label, lib-amplet-labels).
extra_defs.append('def $const(1070) = STRV (%s)' % chars('a1'))
extra_defs.append('def $const(1071) = STRV (%s)' % chars('a2'))

with open(sys.argv[2], 'w') as f:
    f.write(';; Generated by library/tests/gen_library.py. The fixture host parser for\n')
    f.write(';; the library regressions: a finite table of their brackets. Non-normative.\n\n')
    for pieces, result in host:
        f.write('def $hostParse(%s) = %s\n' % (pieces, result))
    for d in extra_defs:
        f.write(d + '\n')

with open(sys.argv[1], 'w') as f:
    f.write('# name\tkind\ttype-or-relation\tquery\texpected\n')
    for r in rows:
        f.write((r if isinstance(r, str) else '\t'.join(r)) + '\n')
