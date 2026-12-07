*** Settings ***
Documentation     Test suite for criterion 8 (table suitability), test cases TC-8.1 to TC-8.6.
...               A table is only offered and can only be booked if the number of guests fits it
...               (between the table's minimum and maximum seats). Groups of more than 8 guests
...               are asked to contact the restaurant.
...
...               Start the server first (own terminal window, own data folder):
...               node server.js --data ./robot-data --now "2026-12-08T10:00"
...               Then run:  robot --outputdir tests/robot/results tests/robot/table_suitability.robot
...
...               Every test cancels its own bookings, so the suite can be repeated on the same data.
Library           RequestsLibrary
Library           Collections
Library           String
Suite Setup       Create Session    app    ${BASE_URL}
Test Teardown     Cancel All Test Bookings

*** Variables ***
${BASE_URL}       http://localhost:3000
${FRIDAY}         2026-12-11
${SATURDAY}       2026-12-12
${TIME}           19:00
@{BOOKINGS}

*** Test Cases ***
TC-8.1 Search for 4 guests only offers suitable tables
    [Documentation]    Normal case, equivalence classes. Class 3-4 guests fits T3-T5 and T6.
    [Tags]    normal    equivalence-classes
    ${ids}=    Offered Tables    ${FRIDAY}    ${TIME}    4
    Lists Should Be Equal    ${ids}    ${{['T3', 'T4', 'T5', 'T6']}}    ignore_order=True

TC-8.2 Boundary values of the 8-seat table T7 (5 to 8 guests)
    [Documentation]    Normal and adverse case, boundary values at the lower limit 5 and the upper limit 8.
    [Tags]    boundary
    Booking Should Be Rejected    T7    4    TABLE_NOT_SUITABLE
    Booking Should Be Accepted    T7    5
    Booking Should Be Accepted    T7    8

TC-8.3 Boundary values of the 2-seat table T1 (1 to 2 guests)
    [Documentation]    Normal and adverse case, boundary value at the upper limit 2.
    [Tags]    boundary
    Booking Should Be Accepted    T1    1
    Booking Should Be Accepted    T1    2
    Booking Should Be Rejected    T1    3    TABLE_NOT_SUITABLE

TC-8.4 Invalid number of guests 0 and 9
    [Documentation]    Adverse case, invalid classes below 1 and above 8.
    ...                The hint "please contact the restaurant" is checked in both languages.
    ...                Showing it in the browser stays a manual demonstration.
    [Tags]    adverse    equivalence-classes    boundary
    FOR    ${guests}    IN    0    9
        ${resp}=    GET On Session    app    /api/availability
        ...    params=date=${FRIDAY}&time=${TIME}&guests=${guests}    expected_status=400
        Should Be Equal    ${resp.json()}[error][fields][guests]    INVALID_GUESTS
        Booking Should Be Rejected    T7    ${guests}    INVALID_GUESTS    field=guests
    END
    ${texts}=    GET On Session    app    /js/i18n.js
    Should Contain    ${texts.text}    More than {max} guests? Please contact the restaurant directly.
    Should Contain    ${texts.text}    Mehr als {max} Personen? Bitte wenden Sie sich direkt an das Restaurant.

TC-8.5 Direct server request for 2 guests at T7 is refused and nothing is saved
    [Documentation]    Adverse case. The request bypasses the app and goes straight to the server.
    [Tags]    adverse    security
    Booking Should Be Rejected    T7    2    TABLE_NOT_SUITABLE
    # nothing saved: T7 is still free for a suitable group at the same time
    ${ids}=    Offered Tables    ${FRIDAY}    ${TIME}    6
    List Should Contain Value    ${ids}    T7

TC-8.6 Couples on Saturday evening never take the large tables
    [Documentation]    Project-relevant risk scenario. Couples book one after another,
    ...                each taking the first table the app offers, until nothing is left for 2.
    ...                Then a group of 6 searches and must still find T6.
    [Tags]    risk
    ${count}=    Set Variable    ${0}
    WHILE    True    limit=20
        ${ids}=    Offered Tables    ${SATURDAY}    ${TIME}    2
        IF    not $ids    BREAK
        List Should Not Contain Value    ${ids}    T6
        List Should Not Contain Value    ${ids}    T7
        Booking Should Be Accepted    ${ids}[0]    2    date=${SATURDAY}    keep=True
        ${count}=    Evaluate    ${count} + 1
    END
    Should Be Equal As Integers    ${count}    5    msg=Couples should fill exactly T1-T5
    ${ids}=    Offered Tables    ${SATURDAY}    ${TIME}    6
    List Should Contain Value    ${ids}    T6

*** Keywords ***
Offered Tables
    [Arguments]    ${date}    ${time}    ${guests}
    ${resp}=    GET On Session    app    /api/availability
    ...    params=date=${date}&time=${time}&guests=${guests}    expected_status=200
    ${ids}=    Evaluate    [t['id'] for t in $resp.json()['tables']]
    RETURN    ${ids}

Send Booking
    [Arguments]    ${table}    ${guests}    ${date}
    ${digits}=    Generate Random String    7    [NUMBERS]
    ${phone}=     Set Variable    0151 ${digits}
    ${body}=      Create Dictionary    date=${date}    time=${TIME}    guests=${${guests}}
    ...           tableId=${table}    name=Robot Test    phone=${phone}
    ${resp}=      POST On Session    app    /api/reservations    json=${body}    expected_status=any
    RETURN    ${resp}    ${phone}

Booking Should Be Accepted
    [Documentation]    Books and checks the answer. Cancels right away unless keep=True,
    ...                so the next boundary value can use the same table and time.
    [Arguments]    ${table}    ${guests}    ${date}=${FRIDAY}    ${keep}=False
    ${resp}    ${phone}=    Send Booking    ${table}    ${guests}    ${date}
    Status Should Be    201    ${resp}
    Should Be Equal    ${resp.json()}[reservation][table][id]    ${table}
    ${booking}=    Create Dictionary    id=${resp.json()}[reservation][id]    phone=${phone}
    IF    ${keep}
        Append To List    ${BOOKINGS}    ${booking}
    ELSE
        POST On Session    app    /api/customer/cancel    json=${booking}    expected_status=200
    END

Booking Should Be Rejected
    [Arguments]    ${table}    ${guests}    ${code}    ${field}=tableId    ${date}=${FRIDAY}
    ${resp}    ${phone}=    Send Booking    ${table}    ${guests}    ${date}
    Status Should Be    400    ${resp}
    Should Be Equal    ${resp.json()}[error][fields][${field}]    ${code}

Cancel All Test Bookings
    FOR    ${booking}    IN    @{BOOKINGS}
        POST On Session    app    /api/customer/cancel    json=${booking}    expected_status=200
    END
    Set Suite Variable    @{BOOKINGS}    @{EMPTY}
