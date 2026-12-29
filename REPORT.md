# CarryPair technical report

## Context and scope

[Caseware](https://www.caseware.com/docs/en-us/cloud/caseware-cloud/engagement-management/financial-statements-preparation/rounding-in-financial-statements) documents rounding differences and how they can be applied to a chosen account. [Certiflex](https://certiflexdimension.com/kb/knowledge-base/financial-reports/rounding-in-financial-statements/) gives an example of drift from rounded line items. The need to control two simultaneous running schedules is a design hypothesis. This project extends a classical [two-way rounding problem](https://doi.org/10.1137/S0895480194264757) with fixed total, locks, a second objective, independent certificates and per-line sensitivity. The classical discrepancy guarantee does not automatically apply with these constraints.

## Model and proof

For each line write the input in thousandths as m = 1000b + f, with b the mathematical floor in whole units and 0 ≤ f < 1000. Choose y in {0,1} and display b + y. Integral lines fix y at zero. Locks can fix a fractional line either way. The required count K of ones equals the rounded grand total less the sum of b. Every integer between the sums of lower and upper row bounds is attainable. Outside this range the job is infeasible.

For a proposed peak D, a prefix containing cumulative remainder F must carry between ceil((F−D)/1000) and floor((F+D)/1000) round-ups, clipped to the prefix size and zero. Check the final total separately. In core.mjs build two chains of n nodes each. The first runs backwards in input order, the second forwards in rank order. Each line sends y from its input node to its rank node. A fixed return edge sends K from the end of chain two to the end of chain one. Conservation makes the flow along each chain edge exactly its prefix count. Thus a feasible integral circulation and a valid display determine one another.

Subtract lower bounds and route the imbalances from a temporary source to a sink. Integer augmentations keep all choices integral. Binary search between −1 and the largest-remainder peak using unweighted paths. At the smallest feasible D, infeasibility at D−1 is witnessed by the total, an empty prefix interval or a cut whose incoming lower bounds exceed its outgoing upper bounds. The reachable side of an unsaturated flow supplies that cut. This also handles zero peak.

At fixed D minimise the sum of absolute line errors. Rounding up instead of down changes error by 1000−2f. Add 1000 per up choice, a constant 1000K overall, to start with nonnegative costs. Use successive shortest augmenting paths with queue-based Bellman–Ford, allowing negative reverse edges. A final all-source distance potential makes every residual reduced cost nonnegative. No improving circulation exists because a circulation decomposes into cycles.

To force one line in the opposite direction, use its residual arc and a cheapest return path. Every other cycle has nonnegative cost. A missing return path, lock or whole line means reversal is blocked at this peak. Zero means another optimal assignment exists. The Python checker rebuilds capacities and flows from the result, checks the lower bound witness and reduced costs, then uses Dijkstra to check all return prices. This verifies the two objectives without trusting solver traversal order. It does not certify the authenticity of the input.

The network has linear size. A search step makes at most O(n) unit augmentations, each O(n) with unweighted paths. Pricing and sensitivity involve O(n) shortest path calls with potential quadratic work per Bellman–Ford call. All monetary and path calculations use safe integers under the stated input limits. Code runs synchronously, so large jobs can briefly pause a browser. CSV and raw JSON are converted by formats.mjs. Both CLI and web use the same planner.

## Evidence and acceptance

| Gate | Measured |
|---|---|
| ≥1,500 small jobs with exact enumeration and reversal checks | 2,896 small plus 9 constrained 400-row jobs, 197,197 assignments, no mismatch |
| Independent certificate checks and corruption rejection | 1,063 cuts, 1,044 empty intervals, 664 final totals and 134 infeasible jobs. Seven oracle mutations and eight proof mutations rejected. |
| ≥400 paired comparisons, strict improvement on example | 600 jobs. Example peak 0.700 vs 1.950 and 1.400 |
| 400 rows under 5 s per solve including reversals, process peak below 384 MiB | Random 162.417 ms, halves 146.506 ms, 120 floor locks 352.434 ms. Peak 109,984 KiB. |
| Browser task, keyboard and file checks | Four widths, both languages, 400 rows, negative amounts, lock conflict, recovery, reload, CSV parity and independent verification. Twelve axe scans with no reported violations. |

[Enumeration](evidence/reference.json) uses an exhaustive signed grid of triples, six rank permutations, 1,600 seeded jobs and nine larger sparse-choice cases. Of 15,225 reversal checks, 411 were free, 611 raised line error and 14,203 were blocked. Seed 290317. The synthetic demo was selected for visible differences and both free and paid reversals. It is separate from the benchmark.

### Paired benchmark

[Raw scores](evidence/benchmark.json) come from 600 unlocked synthetic jobs of 8–60 rows, pseudorandom permutations, amounts from −15.000 to 65.000, seed 291207. Each method uses one thread and finishes on the same inputs without a time cutoff. Twenty warm-up jobs per method, cyclic order, Node 24.22.3 on AMD EPYC 9V74. Times include reversal prices for CarryPair. Totals below sum the 600 per-job scores in display units.

| Method | Sum of peaks | Sum of line errors | Total ms |
|---|---:|---:|---:|
| Largest remainders, input ties first | 931.198 | 5,071.707 | 25.142 |
| Round running input totals | 1,075.309 | 6,603.829 | 20.343 |
| Joint | 422.672 | 6,162.701 | 761.854 |

Largest remainder is optimal for line error alone. Joint reduced the peak on 565 jobs against it, and increased line error on all 565. It tied on the other 35. Against running rounding it improved peak on 567 and increased line error on 176. The running baseline resolves all half ties consistently towards the sign of the final total. Otherwise −0.500 followed by +1.000 would change an integral line. The benchmark includes tie and cost fixtures. Synthetic gains do not estimate savings in an actual reporting workflow.

### Review and reproducibility

Review found a crossing-zero baseline bug, import errors that left stale data ready to apply, ambiguous spaces in labels and low contrast in selected controls. Regression checks include duplicate JSON keys and invalid decimal precision. An early tablet test timed out during a rapid series of downloads. The final script spaces verification batches and checks mouse downloads at tablet width and keyboard downloads on other widths. [Browser checks](evidence/browser.txt) use Chromium viewports, including touch emulation at 320 and 390 px. [axe results](evidence/axe.txt) include computed colour checks on unresolved nodes. Physical devices, screen readers and actual finance-team use remain untested.

From the source root on Linux with Node 24, Python 3.12 and Chromium on PATH, use fresh output paths. See runtime.lock for tested versions. Only browser tests need installed packages.

```sh
node --test test.mjs
node benchmark.mjs > ../scores.json
python3 -I -B reference.py
python3 -I -B certify.py --test
python3 -I -B certify.py examples/festival.json evidence/plan.json
if python3 -I -B certify.py examples/festival.json evidence/damaged.json; then exit 1; fi
python3 -m venv ../env
../env/bin/python -m pip install -r requirements.txt
npm ci --prefix qa --ignore-scripts
../env/bin/python -I -B browser.py ../shots
../env/bin/python -I -B a11y.py
python3 -I -B release.py ../source.zip
python3 -I -B release.py --site ../site.zip
```

Compare counts and scores allowing for variable memory and time. The recovery archive includes MANIFEST.sha256. The site contains only the eight entries in release.py's WEB list. MIT covers the application, generated examples and adapted MIT release and test harness. The test-only installations include Playwright (Apache-2.0), greenlet (MIT and PSF), typing_extensions (PSF), pyee (MIT) and axe-core (MPL-2.0). No fonts, third-party scripts or services are required at runtime. Unicode categories may vary on different runtime versions. Use common characters for interoperable IDs.
