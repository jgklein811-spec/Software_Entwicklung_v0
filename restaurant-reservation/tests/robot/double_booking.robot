*** Settings ***
Documentation     Test suite for the acceptance criterion "no double booking", test cases TC-DB-1 to TC-DB-4.
...               Given a table is booked for a time, when another guest tries to book the same table
...               for an overlapping time (also at the same moment), then exactly one reservation is
...               saved and the other guest gets a clear "table taken" answer with the tables still free.
...
...               Start the server first (own terminal window, own data folder):
...               node server.js --data ./robot-data --now "2026-12-08T10:00"
...               Then run:  robot --outputdir tests/robot/results tests/robot/double_booking.robot
...
...               Every test cancels its own bookings, so the suite can be repeated on the same data.
Library           RequestsLibrary
Library           Collections
Library           String
Library           ParallelBooking.py
Suite Setup       Create Session    app    ${BASE_URL}
Test Teardown     Cancel All Test Bookings

*** Variables ***
${BASE_URL}       http://localhost:3000
${DATE}           2026-12-17
${TIME}           19:00
${TABLE}          T4
${PARALLEL}       20
@{BOOKINGS}

*** Test Cases ***
TC-DB-1 A second booking for the same table and time is refused
    [Documentation]    Normal case. Guest A books T4 at 19:00, then guest B tries the same table and time.
    [Tags]    double-booking    normal
    Book And Expect Success    ${TABLE}    ${TIME}    Guest A
    ${resp}=    Send Booking    ${TABLE}    ${TIME}    Guest B
    Status Should Be    409    ${resp}
    Should Be Equal    ${resp.json()}[error][code]    TABLE_TAKEN
    # clear answer: B immediately sees which tables are still free, and T4 is not among them
    ${free}=    Evaluate    [t['id'] for t in $resp.json()['error']['tables']]
    Should Not Be Empty    ${free}
    List Should Not Contain Value    ${free}    ${TABLE}
    Table Should Not Be Offered    ${TABLE}    ${TIME}

TC-DB-2 Overlapping times within the 90 minutes are refused too
    [Documentation]    Boundary values. A reservation blocks the table for 90 minutes:
    ...                18:00 and 20:00 overlap with 19:00, 17:30 and 20:30 do not.
    [Tags]    double-booking    boundary
    Book And Expect Success    ${TABLE}    ${TIME}    Guest A
    FOR    ${slot}    IN    18:00    18:30    19:30    20:00
        ${resp}=    Send Booking    ${TABLE}    ${slot}    Guest B
        Status Should Be    409    ${resp}    msg=${slot} overlaps with ${TIME}
    END
    Table Should Be Offered    ${TABLE}    17:30
    Table Should Be Offered    ${TABLE}    20:30

TC-DB-3 Many guests pressing Reserve at the same moment: exactly one wins
    [Documentation]    Risk scenario from the finding. ${PARALLEL} requests for the same table and time
    ...                are released together. Exactly one is saved, all others get TABLE_TAKEN.
    [Tags]    double-booking    concurrency
    ${results}=    Send Parallel Bookings    ${BASE_URL}    ${PARALLEL}    ${DATE}    ${TIME}    4    ${TABLE}
    ${created}=    Evaluate    [r for r in $results if r['status'] == 201]
    ${taken}=      Evaluate    [r for r in $results if r['status'] == 409 and r['code'] == 'TABLE_TAKEN']
    FOR    ${r}    IN    @{created}
        Append To List    ${BOOKINGS}    ${{ {'id': $r['id'], 'phone': $r['phone']} }}
    END
    ${n_created}=    Get Length    ${created}
    Length Should Be    ${created}    1    msg=Exactly one booking must be saved, but ${n_created} of ${PARALLEL} were saved
    ${expected_taken}=    Evaluate    ${PARALLEL} - 1
    Length Should Be    ${taken}    ${expected_taken}    msg=All other guests must get TABLE_TAKEN
    Table Should Not Be Offered    ${TABLE}    ${TIME}

TC-DB-4 After the owner cancels, the table can be booked again
    [Documentation]    Regression check. The rule must not block the table for ever.
    [Tags]    double-booking    regression
    ${id}    ${phone}=    Book And Expect Success    ${TABLE}    ${TIME}    Guest A
    ${resp}=    POST On Session    app    /api/customer/cancel    json=${{ {'id': $id, 'phone': $phone} }}    expected_status=200
    Table Should Be Offered    ${TABLE}    ${TIME}
    Book And Expect Success    ${TABLE}    ${TIME}    Guest B

*** Keywords ***
Send Booking
    [Arguments]    ${table}    ${time}    ${name}
    ${digits}=    Generate Random String    7    [NUMBERS]
    ${phone}=     Set Variable    0151 ${digits}
    ${body}=      Create Dictionary    date=${DATE}    time=${time}    guests=${4}
    ...           tableId=${table}    name=${name}    phone=${phone}
    ${resp}=      POST On Session    app    /api/reservations    json=${body}    expected_status=any
    IF    ${resp.status_code} == 201
        Append To List    ${BOOKINGS}    ${{ {'id': $resp.json()['reservation']['id'], 'phone': $phone} }}
    END
    RETURN    ${resp}

Book And Expect Success
    [Arguments]    ${table}    ${time}    ${name}
    ${resp}=    Send Booking    ${table}    ${time}    ${name}
    Status Should Be    201    ${resp}
    Should Be Equal    ${resp.json()}[reservation][table][id]    ${table}
    ${last}=    Get From List    ${BOOKINGS}    -1
    RETURN    ${last}[id]    ${last}[phone]

Offered Tables
    [Arguments]    ${time}
    ${resp}=    GET On Session    app    /api/availability
    ...    params=date=${DATE}&time=${time}&guests=4    expected_status=200
    ${ids}=    Evaluate    [t['id'] for t in $resp.json()['tables']]
    RETURN    ${ids}

Table Should Not Be Offered
    [Arguments]    ${table}    ${time}
    ${ids}=    Offered Tables    ${time}
    List Should Not Contain Value    ${ids}    ${table}    msg=${table} must no longer be offered at ${time}

Table Should Be Offered
    [Arguments]    ${table}    ${time}
    ${ids}=    Offered Tables    ${time}
    List Should Contain Value    ${ids}    ${table}    msg=${table} must be offered at ${time}

Cancel All Test Bookings
    FOR    ${b}    IN    @{BOOKINGS}
        POST On Session    app    /api/customer/cancel    json=${b}    expected_status=any
    END
    ${empty}=    Create List
    Set Suite Variable    @{BOOKINGS}    @{empty}
