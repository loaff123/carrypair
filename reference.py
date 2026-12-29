"""Small-instance oracle using full Cartesian enumeration and signed integers."""
from collections import Counter
from itertools import permutations, product
import json
from pathlib import Path
import random
import subprocess
import sys
sys.path.insert(0, str(Path(__file__).resolve().parent))
import certify

SEED = 290317
BATCH = """
import {solve} from './core.mjs'
import {readFileSync} from 'node:fs'
const jobs = JSON.parse(readFileSync(0, 'utf8'))
const answers = jobs.map(job => solve(job))
process.stdout.write(JSON.stringify(answers))
"""


def job(amounts, ranks, locks=None):
    return {'rows': [dict(id=f'R{i}', m=m, rank=ranks[i],
                          lock=locks[i] if locks else 'free')
                     for i, m in enumerate(amounts)]}


def cases():
    # Cover every order of every triple on this grid, including exact halves.
    for amounts in product((-1100, -500, 0, 125, 500, 950), repeat=3):
        for ranks in permutations((1, 2, 3)):
            yield job(amounts, ranks)

    # Force large prefix excursions beyond a single unit. Even for these
    # 400-row jobs at most eight decisions require enumeration.
    large = [-500, 500] * 200
    order = list(range(1, 401))
    zigzag = order[::2] + order[1::2]
    for ranks in (order, order[::-1], zigzag):
        yield job(large, ranks, ['up'] * 200 + ['down'] * 200)
        yield job(large, ranks, ['up'] * 196 + ['free'] * 8 + ['down'] * 196)
        yield job(large, ranks, ['up'] * 201 + ['down'] * 199)

    rng = random.Random(SEED)
    for k in range(1600):
        n = 1 + k % 11
        ranks = list(range(1, n + 1))
        rng.shuffle(ranks)
        values = []
        locks = []
        for _ in range(n):
            f = rng.choice((1, 499, 500, 501, 999, 0)) if k % 2 else rng.randrange(1000)
            values.append(1000 * rng.randint(-500, 500) + f)
            locks.append(rng.choice(('up', 'down')) if f and rng.randrange(5) < k % 4
                         else 'free')
        yield job(values, ranks, locks)


def options(row):
    q, r = divmod(row['m'], 1000)
    if not r or row['lock'] == 'down':
        return (q,)
    if row['lock'] == 'up':
        return (q + 1,)
    return (q, q + 1)


def enumerate_plans(rows, counts):
    raw = [r['m'] for r in rows]
    total = sum(raw)
    target = (abs(total) + 500) // 1000 * (-1 if total < 0 else 1)
    order = sorted(range(len(rows)), key=lambda i: rows[i]['rank'])
    candidates = {}
    for values in product(*(options(r) for r in rows)):
        counts['assignments'] += 1
        if sum(values) != target:
            continue
        differences = [1000 * v - m for v, m in zip(values, raw)]
        peak = 0
        for sequence in (range(len(rows)), order):
            drift = 0
            for i in sequence:
                drift += differences[i]
                peak = max(peak, abs(drift))
        candidates[values] = (peak, sum(map(abs, differences)))
    return target, candidates


def check(target, candidates, result):
    if type(result['target']) is not int or result['target'] != target:
        raise ValueError('target')
    if result['ok'] is not bool(candidates):
        raise ValueError('feasibility')
    if not candidates:
        return []
    values = tuple(result['values'])
    if any(type(v) is not int for v in values) or values not in candidates:
        raise ValueError('allocation')
    peak, error = min(candidates.values())
    if candidates[values] != (peak, error):
        raise ValueError('suboptimal')
    if type(result['peak']) is not int or result['peak'] != peak:
        raise ValueError('peak')
    if type(result['error']) is not int or result['error'] != error:
        raise ValueError('error')
    costs = []
    for i, value in enumerate(values):
        # Compare against the chosen optimum, allowing other rows to change.
        costs.append(min((e - error for x, (p, e) in candidates.items()
                          if p == peak and x[i] != value), default=None))
    if (result['extra'] != costs or
            any(c is not None and type(c) is not int for c in result['extra'])):
        raise ValueError('extra')
    return costs


def negative_controls():
    target, candidates = enumerate_plans(job([250, 750], [2, 1])['rows'], Counter())
    valid = dict(ok=True, target=1, values=[0, 1], peak=250, error=500, extra=[None, None])
    check(target, candidates, valid)
    rejected = []
    for reason, change in [
        ('target', dict(target=0)),
        ('feasibility', dict(ok=False)),
        ('allocation', dict(values=[1, 1])),
        ('suboptimal', dict(values=[1, 0], peak=750, error=1500)),
        ('peak', dict(peak=249)),
        ('error', dict(error=501)),
        ('extra', dict(extra=[0, None]))
    ]:
        try:
            check(target, candidates, valid | change)
        except ValueError as exc:
            if str(exc) != reason:
                raise
            rejected.append(reason)
        else:
            raise RuntimeError(f'accepted corruption of {reason}')
    return rejected


def main():
    inputs = list(cases())
    out = subprocess.run(['node', '--input-type=module', '-e', BATCH],
                         cwd=Path(__file__).resolve().parent,
                         input=json.dumps(inputs), text=True,
                         stdout=subprocess.PIPE, check=True, timeout=90)
    answers = json.loads(out.stdout)
    counts = Counter()
    for index, (data, answer) in enumerate(zip(inputs, answers, strict=True)):
        rows = data['rows']
        target, candidates = enumerate_plans(rows, counts)
        try:
            costs = check(target, candidates, answer)
        except Exception as exc:
            raise RuntimeError(json.dumps(dict(index=index, job=data, actual=answer,
                                              best=min(candidates.values(), default=None)))) from exc
        kind = certify.check(data, dict(job=data, result=answer))
        counts['proof_' + kind] += 1
        counts['jobs'] += 1
        counts['lockedJobs'] += any(r['lock'] != 'free' for r in rows)
        total = sum(r['m'] for r in rows)
        counts['negativeHalfTotals'] += total < 0 and total % 1000 == 500
        counts['maxRowsJobs'] += len(rows) == 400
        if not candidates:
            counts['infeasible'] += 1
            continue
        counts['feasible'] += 1
        counts['multipleOptima'] += 0 in costs
        counts['reversalChecks'] += len(costs)
        counts['blocked'] += costs.count(None)
        counts['freeReversals'] += costs.count(0)
        counts['paidReversals'] += sum(c is not None and c > 0 for c in costs)
    print(json.dumps(dict(counts, seed=SEED, mismatches=0,
                          rejectedMutations=negative_controls()), sort_keys=True))


if __name__ == '__main__':
    main()
