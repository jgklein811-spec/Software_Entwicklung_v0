*** Settings ***
Documentation     Strong normal equivalence class test: number of guests (x) x table (y).
...               Guest classes: {1}, {2}, {3,4}, {5,6}, {7,8}. Table classes: {T1,T2}, {T3,T4,T5}, {T6}, {T7}.
...               One representative per class, 5 x 4 = 20 cases (8 valid, 12 invalid).
...
...               Start the server first (second terminal window):
...               node server.js --data ./robot-data --now "2026-12-08T10:00"
...               Then run:  robot --outputdir tests/robot/results tests/robot/table_size.robot
Library           RequestsLibrary
Library           String
Suite Setup       Create Session    app    ${BASE_URL}
Test Template     Booking Should Be

*** Variables ***
${BASE_URL}       http://localhost:3000
${TIME}           19:00

*** Test Cases ***                     GUESTS    TABLE    DATE          EXPECTED
1 guest at T1 (1-2 seats)              1         T1       2026-12-09    BOOKED
1 guest at T4 (2-4 seats)              1         T4       2026-12-09    REJECTED
1 guest at T6 (3-6 seats)              1         T6       2026-12-09    REJECTED
1 guest at T7 (5-8 seats)              1         T7       2026-12-09    REJECTED
2 guests at T1 (1-2 seats)             2         T1       2026-12-10    BOOKED
2 guests at T4 (2-4 seats)             2         T4       2026-12-11    BOOKED
2 guests at T6 (3-6 seats)             2         T6       2026-12-09    REJECTED
2 guests at T7 (5-8 seats)             2         T7       2026-12-09    REJECTED
4 guests at T1 (1-2 seats)             4         T1       2026-12-09    REJECTED
4 guests at T4 (2-4 seats)             4         T4       2026-12-12    BOOKED
4 guests at T6 (3-6 seats)             4         T6       2026-12-13    BOOKED
4 guests at T7 (5-8 seats)             4         T7       2026-12-09    REJECTED
6 guests at T1 (1-2 seats)             6         T1       2026-12-09    REJECTED
6 guests at T4 (2-4 seats)             6         T4       2026-12-09    REJECTED
6 guests at T6 (3-6 seats)             6         T6       2026-12-15    BOOKED
6 guests at T7 (5-8 seats)             6         T7       2026-12-16    BOOKED
8 guests at T1 (1-2 seats)             8         T1       2026-12-09    REJECTED
8 guests at T4 (2-4 seats)             8         T4       2026-12-09    REJECTED
8 guests at T6 (3-6 seats)             8         T6       2026-12-09    REJECTED
8 guests at T7 (5-8 seats)             8         T7       2026-12-17    BOOKED

*** Keywords ***
Booking Should Be
    [Arguments]    ${guests}    ${table}    ${date}    ${expected}
    ${digits}=    Generate Random String    7    [NUMBERS]
    ${phone}=     Set Variable    0151 ${digits}
    ${body}=      Create Dictionary    date=${date}    time=${TIME}    guests=${${guests}}
    ...           tableId=${table}    name=Robot Test    phone=${phone}
    ${resp}=      POST On Session    app    /api/reservations    json=${body}    expected_status=any
    IF    '${expected}' == 'BOOKED'
        Status Should Be    201    ${resp}
        # cancel again, so the test can be repeated on the same data
        ${cancel}=    Create Dictionary    id=${resp.json()}[reservation][id]    phone=${phone}
        POST On Session    app    /api/customer/cancel    json=${cancel}    expected_status=200
    ELSE
        Status Should Be    400    ${resp}
        Should Be Equal    ${resp.json()}[error][fields][tableId]    TABLE_NOT_SUITABLE
    END
