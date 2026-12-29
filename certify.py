"""Check CarryPair's integer certificates without running a flow solver.

Use canonical JSON integers, a job file from a trusted source, and a separately
obtained report. The check proves claims for that job, not its provenance.
"""
import argparse
from copy import deepcopy
from heapq import heappop, heappush
from itertools import accumulate
import json
from pathlib import Path


def require(test, name):
    if not test:
        raise ValueError(name)


def unique(pairs):
    obj = dict(pairs)
    require(len(obj) == len(pairs), 'duplicate JSON keys')
    return obj


def reject(token):
    raise ValueError('write numbers as JSON integers')


def read(path):
    with Path(path).open('rb') as stream:
        buf = stream.read(2_097_153)
    require(len(buf) <= 2_097_152, 'file exceeds 2 MiB')
    return json.loads(buf.decode('utf-8'), object_pairs_hook=unique,
                      parse_float=reject, parse_constant=reject)


def fields(obj, names):
    require(type(obj) is dict and obj.keys() == set(names.split()), 'wrong fields')


def integers(a, size):
    require(type(a) is list and len(a) == size and all(type(i) is int for i in a),
            'integer vector')


def validate(job):
    fields(job, 'rows')
    rows = job['rows']
    require(type(rows) is list and 1 <= len(rows) <= 400, 'size')
    names, ranks = set(), set()
    for row in rows:
        fields(row, 'id rank m lock')
        name, rank, m, lock = (row[x] for x in ('id', 'rank', 'm', 'lock'))
        require(type(name) is str and 1 <= len(name) <= 32 and name[0].isalnum()
                and name.strip() == name and name not in names
                and all(c.isalnum() or c in ' ._-' for c in name), 'id')
        require(type(rank) is int and 1 <= rank <= len(rows) and rank not in ranks, 'rank')
        require(type(m) is int and abs(m) < 10**12, 'amount')
        require(lock == 'free' or (m % 1000 and lock in ('down', 'up')), 'lock')
        names.add(name)
        ranks.add(rank)
    return rows


def distance(graph, start, end):
    """Dijkstra on the nonnegative reduced costs, None if unreachable."""
    best = {start: 0}
    queue = [(0, start)]
    while queue:
        d, u = heappop(queue)
        if u == end:
            return d
        if d != best[u]:
            continue
        for v, w in graph[u]:
            if v not in best or d + w < best[v]:
                best[v] = d + w
                heappush(queue, (d + w, v))
    return None


def check(job, report):
    rows = validate(job)
    fields(report, 'job result')
    validate(report['job'])
    require(job == report['job'], 'input mismatch')
    r = report['result']
    n = len(rows)
    orders = [list(range(n)), sorted(range(n), key=lambda i: rows[i]['rank'])]
    amounts = [row['m'] for row in rows]
    grand = sum(amounts)
    target = ((abs(grand) + 500) // 1000) * (-1 if grand < 0 else 1)
    base = [m // 1000 for m in amounts]
    lo = [int(row['lock'] == 'up') for row in rows]
    hi = [int(row['lock'] != 'down' and row['m'] % 1000 != 0) for row in rows]
    limits = [sum(base) + sum(x) for x in (lo, hi)]
    if not limits[0] <= target <= limits[1]:
        fields(r, 'ok target range')
        integers(r['range'], 2)
        require(r['ok'] is False and r['range'] == limits and type(r['target']) is int
                and r['target'] == target, 'infeasibility')
        return 'infeasible'

    fields(r, 'ok target values paths error peak proof dual extra')
    values, dual = r['values'], r['dual']
    integers(values, n)
    integers(dual, 2*n)
    require(r['ok'] is True and type(r['target']) is int and
            sum(values) == target == r['target'], 'total')
    up = [x - y for x, y in zip(values, base)]
    require(all(l <= x <= h for l, x, h in zip(lo, up, hi)), 'line bounds')
    delta = [1000*v - m for v, m in zip(values, amounts)]
    paths = [list(accumulate(delta[i] for i in order)) for order in orders]
    require(type(r['paths']) is list and len(r['paths']) == 2, 'orders')
    for path in r['paths']:
        integers(path, n)
    peak = max(abs(x) for path in paths for x in path)
    require(r['paths'] == paths and type(r['peak']) is int and r['peak'] == peak, 'prefixes')
    require(type(r['error']) is int and r['error'] == sum(map(abs, delta)), 'line errors')

    # Graph nodes 0..n-1 in file order and n..2n-1 in rank order.
    # The shown solution fixes the flow on every arc. Each round-up
    # contributes 1000 extra cost, constant since the total is fixed.
    arcs = [(i, n+row['rank']-1, lo[i], hi[i], up[i], 2000 - 2*(row['m'] % 1000))
            for i, row in enumerate(rows)]
    count = target - sum(base)
    arcs.append((2*n-1, n-1, count, count, count, 0))

    def prefixes(limit):
        for k, order in enumerate(orders):
            remainder = flow = 0
            for i, index in enumerate(order[:-1]):
                remainder += amounts[index] % 1000
                flow += up[index]
                lower = max(0, (remainder-limit+999)//1000)
                upper = min(i+1, (remainder+limit)//1000)
                u, v = (i+1, i) if k == 0 else (n+i, n+i+1)
                yield (k, i), (u, v, lower, upper, flow, 0)

    # At a peak one thousandth smaller, even a single impossible
    # prefix or a strictly positive incoming cut deficit suffices.
    proof = r['proof']
    require(type(proof) is dict, 'proof')
    tighter = dict(prefixes(peak-1))
    if proof.get('type') == 'total':
        fields(proof, 'type')
        require(abs(1000*target - grand) == peak, 'total lower bound')
    elif proof.get('type') == 'interval':
        fields(proof, 'type order index')
        key = proof['order'], proof['index']
        require(all(type(i) is int for i in key) and key in tighter, 'prefix index')
        require(tighter[key][2] > tighter[key][3], 'empty interval')
    else:
        fields(proof, 'type inside deficit')
        inside = proof['inside']
        require(proof['type'] == 'cut' and type(inside) is list, 'cut')
        integers(inside, len(inside))
        nodes = set(inside)
        require(len(nodes) == len(inside) and nodes <= set(range(2*n)), 'cut vertices')
        gap = 0
        for u, v, l, h, _, _ in arcs + list(tighter.values()):
            if u not in nodes and v in nodes:
                gap += l
            if u in nodes and v not in nodes:
                gap -= h
        require(type(proof['deficit']) is int and gap == proof['deficit'] > 0, 'cut deficit')

    # Nonnegative reduced costs exclude every improving cycle.
    graph = [[] for _ in dual]
    reversals = []
    balance = [0]*len(graph)
    for u, v, l, h, x, c in arcs + [e for _, e in prefixes(peak)]:
        require(l <= x <= h, 'arc capacity')
        balance[u] -= x
        balance[v] += x
        reduced = c + dual[u] - dual[v]
        if x < h:
            graph[u].append((v, reduced))
        if x > l:
            graph[v].append((u, -reduced))
        if c:
            reversals.append(None if l == h else (u, v, reduced) if x == l else (v, u, -reduced))
    require(not any(balance), 'conservation')
    require(all(w >= 0 for adj in graph for _, w in adj), 'negative reduced cost')

    # Forcing a line to flip consumes its residual arc and a return
    # path. Potentials cancel around this cycle.
    require(type(r['extra']) is list and len(r['extra']) == n, 'sensitivity')
    for i, edge in enumerate(reversals):
        expected = None
        if edge is not None:
            u, v, w = edge
            d = distance(graph, v, u)
            if d is not None:
                expected = d + w
        given = r['extra'][i]
        require(type(given) is type(expected) and given == expected, 'reversal cost')
    return proof['type']


def selftest():
    report = read(Path(__file__).parent / 'evidence' / 'plan.json')
    job = report['job']
    require(check(job, report) == 'cut', 'expected demo cut')
    bad = []
    for field in ('peak', 'error', 'values', 'extra', 'proof', 'dual', 'job', 'paths'):
        copy = deepcopy(report)
        r = copy['result']
        if field == 'proof':
            r[field]['deficit'] += 1
        elif field == 'dual':
            # Make a residual arc's reduced cost negative.
            i = next(i for i, row in enumerate(job['rows'])
                     if row['lock'] == 'free' and row['m'] % 1000)
            down = r['values'][i] == job['rows'][i]['m']//1000
            r[field][i] += -10**10 if down else 10**10
        elif field == 'extra':
            r[field][0] = -1
        elif field == 'values':
            r[field][0] += 1
        elif field == 'job':
            copy['job']['rows'][0]['m'] += 1
        elif field == 'paths':
            r[field][1][0] += 1
        else:
            r[field] += 1
        try:
            check(job, copy)
        except ValueError:
            bad.append(field)
        else:
            raise ValueError('accepted corruption in ' + field)
    print('Rejected changes to', ', '.join(bad))


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--test', action='store_true')
    parser.add_argument('files', nargs='*')
    args = parser.parse_args()
    try:
        if args.test and not args.files:
            selftest()
        elif not args.test and len(args.files) == 2:
            print('Verified', check(*map(read, args.files)))
        else:
            parser.error('supply job.json report.json or --test')
    except (ValueError, OSError, RecursionError) as exc:
        parser.exit(1, 'Cannot verify: ' + str(exc) + '\n')
