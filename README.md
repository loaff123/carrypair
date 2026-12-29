# CarryPair

[Open CarryPair](https://loaff123.github.io/carrypair/) · [简体中文](#简体中文)

A festival budget totals 100.850 thousand dollars. Its cash schedule and priority list must show the **same** whole amounts and add up to 101. Rounding by largest remainder makes one running subtotal drift by 1.950. CarryPair limits that drift to 0.700 across both lists. The trade-off is higher total absolute line error, 5.450 instead of 4.050.

Use it for presentation when readers follow a schedule in two orders. Keep exact amounts in the ledger. The [festival](examples/festival.json) is synthetic and deliberately illustrates the trade-off.

## Try it

Run `node cli.mjs demo` offline with Node 24. No packages required.

```text
Remainder peak 1.950 line error 4.050
Running peak 1.400 line error 6.450
Joint peak 0.700 line error 5.450
Display total 101
```

For the browser tool run `python3 -m http.server 8000 --bind 127.0.0.1` from this folder and open [localhost](http://127.0.0.1:8000/). Click **Floor** on Lighting. It drops from 11 to 10 without increasing either error measure. Clear the lock, then try Floor on Rent. The peak stays at 0.700 but total line error increases by 0.100. The chart markers track the same line in both orders. Use the table's Input and Rank switches for exact running values.

## Bring a budget

Choose **Edit data** and paste this example, or load a job JSON. The first row of data is the first step in the input order. Rank 1 comes first in the other order.

```csv
id,amount,rank,lock
Venue,12.450,2,free
Rebate,-1.725,3,down
Transport,4.900,1,free
```

* Use 1–400 rows with each rank from 1 to N exactly once. Use unquoted commas or tabs as separators. Amounts have up to nine integer digits and three decimals in one common display unit. A negative sign is allowed. No thousands separators or exponent notation.
* Unique IDs start with a letter or number and contain up to 32 letters, numbers, spaces, dots, underscores or hyphens. No trailing spaces. Treat IDs as text in spreadsheet imports to preserve leading zeros.
* Use free, down (floor) or up (ceiling). Whole lines must be free. For −1.725, down means −2. The total rounds to nearest, with halves away from zero. [Conflicting locks](examples/conflict.csv) produce a reachable range and disable result CSV.
* Job JSON contains a rows array with id, m, rank and lock. Integer m is **thousandths**, so 12.450 is 12450. Use unique keys and plain decimal integers without negative zero. Files must be UTF-8, at most 1 MiB. The output CSV contains additional audit columns. Use Job JSON to reopen a plan's inputs.

## Verify a result

```sh
node cli.mjs plan examples/festival.json > proof.json
node cli.mjs csv examples/festival.json > display.csv
node cli.mjs verify examples/festival.json proof.json
python3 -I -B certify.py examples/festival.json proof.json
```

The Node check recomputes the deterministic plan. The Python checker uses a separate proof of optimality without running the optimiser. You can substitute the browser's Job JSON and Proof JSON. Keep a trusted copy of the input. Processing stays on your device, and downloaded files include the original amounts.

A reversal price applies to one constraint at a time. A reversal marked “blocked” in CSV cannot be taken at the current peak with current locks. The model only controls running sums from the start of each order. It does not enforce arbitrary subtotals or legal rounding rules. See the [report and reproduction steps](REPORT.md) and [MIT licence](LICENSE).

## 简体中文

同一份预算按时间和优先级展示，要求每行取整金额一致、两张表的合计相同。CarryPair 先压低两种顺序中最严重的累计偏差，再最小化逐行绝对误差和。合成节庆样例中，最大累计偏差从最大余数法的 1.950 降至 0.700，代价是逐行绝对误差和从 4.050 增至 5.450。

使用 Node 24 运行 `node cli.mjs demo`。网页可在源码目录运行 `python3 -m http.server 8000 --bind 127.0.0.1` 后打开[本机入口](http://127.0.0.1:8000/)，切换简体中文。将 Lighting 向下锁定，显示金额从 11 降到 10，两项误差均不增加。清除锁定，再将 Rent 向下锁定，逐行误差和增加 0.100。

“编辑数据”支持粘贴上方格式的 CSV 或制表符数据。每批 1 至 400 行，编号唯一，排名从 1 至行数各用一次。金额统一单位，整数部分最多九位、小数最多三位。free 表示自由，up 向上锁定，down 向下锁定，整数行用 free。总额就近取整，恰好一半时远离零。任务 JSON 的 m 是展示单位的千分之一。下载任务与证明 JSON 后，可按上方命令用 Python 独立验证。

只控制从第一行开始的累计值，不能保证任意分组的小计。各行反向代价不能直接相加。该工具仅用于报表展示，保留原始精确账目，下载文件也含原始金额。详见[技术报告](REPORT.md)与 [MIT 许可](LICENSE)。
