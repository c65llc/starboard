# Script coverage metadata plan

Related: #183

1. Add failing preparation ordering, error propagation, and uncovered-mode tests.
2. Prepare metadata through one serial CLI --help subprocess before testscript.Run; reject command errors or unexpected stderr.
3. Run covered command tests, full local gate, and review/CI before queued merge.
