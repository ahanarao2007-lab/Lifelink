# LifeLink test table
Run the Postman collection (Runner, all 12 requests) and fill the last column.

| # | Test | Expected | Result |
|---|---|---|---|
| 1 | GET /health | 200 | |
| 2 | Register hospital | 200, or 400 if it already exists | |
| 3 | Login hospital | 200 and a token | |
| 4 | Hospital creates O+ request | 200 and request id | |
| 5 | Register donor in Mysuru | 200, or 400 if it already exists | |
| 6 | Login donor | 200 and a token | |
| 7 | Donor lists requests with ?from=mysuru | 200, sorted by distanceKm ascending | |
| 8 | Donor volunteers | 200 | |
| 9 | Hospital matches, radius=200 | 200, donors have distanceKm | |
| 10 | Donor tries to post a request | 403 | |
| 11 | Request list without token | 401 | |
| 12 | GET /api/stats | 200 | |

Manual UI tests: wrong password shows an error; donor on a phone screen; dark mode; empty request list message.
