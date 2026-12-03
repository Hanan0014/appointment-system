import pytest

NIMAL = {"full_name": "Nimal Test", "phone": "0400 000 001", "date_of_birth": "1990-01-31"}


@pytest.fixture
def nimal(auth_client):
    return auth_client.post("/patients", json=NIMAL).json()


def search(client, q):
    response = client.get("/patients", params={"q": q})
    assert response.status_code == 200
    return [p["full_name"] for p in response.json()]


def test_create_patient(auth_client):
    response = auth_client.post("/patients", json=NIMAL)

    assert response.status_code == 201
    assert response.json() == {"id": 1, **NIMAL, "email": None}


def test_edit_changes_only_the_fields_sent(auth_client, nimal):
    url = f"/patients/{nimal['id']}"

    assert auth_client.patch(url, json={"email": "n@example.com"}).json() == {
        **nimal, "email": "n@example.com",
    }
    assert auth_client.patch(url, json={"phone": "0499"}).json()["email"] == "n@example.com"
    assert auth_client.patch(url, json={"email": None}).json()["email"] is None


@pytest.mark.parametrize("q", ["nimal", "MAL T", "0400 000", "0001", ""])
def test_search_finds_by_name_and_phone(auth_client, nimal, q):
    assert search(auth_client, q) == ["Nimal Test"]


@pytest.mark.parametrize("q", ["zzz", "%", "_", "1990"])
def test_search_without_a_match(auth_client, nimal, q):
    assert search(auth_client, q) == []


def test_phone_search_ignores_spaces(auth_client, nimal):
    assert search(auth_client, "0400000001") == ["Nimal Test"]
    assert search(auth_client, "04 00 00") == ["Nimal Test"]


def test_search_is_sorted_and_limited_to_20(auth_client):
    for number in range(21, 0, -1):
        auth_client.post("/patients", json={**NIMAL, "full_name": f"Pat {number:02}"})

    assert search(auth_client, "Pat") == [f"Pat {number:02}" for number in range(1, 21)]


@pytest.mark.parametrize(
    "change",
    [
        {"full_name": " "},
        {"full_name": None},
        {"phone": ""},
        {"date_of_birth": "2100-01-01"},
        {"date_of_birth": "0001-01-01"},
        {"date_of_birth": "not a date"},
        {"email": " "},
        {"email": "not-an-email"},
        {"email": "a@b"},
        {"email": "two words@example.com"},
        {"email": "a@b@example.com"},
        {"full_name": "a\x00"},
    ],
)
def test_bad_patient_422(auth_client, nimal, change):
    assert auth_client.post("/patients", json={**NIMAL, **change}).status_code == 422
    assert auth_client.patch(f"/patients/{nimal['id']}", json=change).status_code == 422


def test_search_rejects_null_characters(auth_client):
    assert auth_client.get("/patients", params={"q": "a\x00"}).status_code == 422


def test_unknown_patient_404(auth_client):
    assert auth_client.patch("/patients/999", json={"phone": "1"}).status_code == 404


def test_blank_and_bad_email_messages_are_readable(auth_client):
    body = {**NIMAL, "full_name": " ", "email": "bad"}
    detail = auth_client.post("/patients", json=body).json()["detail"]

    messages = {item["loc"][-1]: item["msg"] for item in detail}
    assert messages == {
        "full_name": "Value error, Cannot be blank",
        "email": "Value error, Enter a valid email address",
    }
