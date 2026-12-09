"""Robot Framework keyword library: send many booking requests at the same moment.

Robot itself runs keywords one after another. To test the double-booking rule
under real concurrency, this library starts one thread per guest and releases
them together with a barrier, so all requests reach the server at once.
"""

import random
import threading

import requests


def send_parallel_bookings(base_url, count, date, time, guests, table_id):
    """Sends `count` bookings for the same table and time at once.

    Returns a list of dictionaries with `status`, `code` (error code or None),
    `id` and `phone` (needed to cancel the successful booking afterwards).
    """
    count = int(count)
    barrier = threading.Barrier(count)
    results = [None] * count

    def guest(i):
        phone = "0151 " + "".join(random.choice("0123456789") for _ in range(7))
        body = {
            "date": date, "time": time, "guests": int(guests), "tableId": table_id,
            "name": f"Robot Parallel {i}", "phone": phone,
        }
        barrier.wait()  # all threads start the request together
        resp = requests.post(f"{base_url}/api/reservations", json=body, timeout=10)
        data = resp.json()
        results[i] = {
            "status": resp.status_code,
            "code": (data.get("error") or {}).get("code"),
            "id": (data.get("reservation") or {}).get("id"),
            "phone": phone,
        }

    threads = [threading.Thread(target=guest, args=(i,)) for i in range(count)]
    for t in threads:
        t.start()
    for t in threads:
        t.join()
    return results
