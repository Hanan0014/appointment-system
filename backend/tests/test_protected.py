from app.main import app

PUBLIC = {("get", "/health"), ("post", "/auth/login")}


def test_every_other_route_needs_a_token(client):
    """Reads the real route list, so a new unprotected route fails this test."""
    routes = [
        (method, path)
        for path, methods in app.openapi()["paths"].items()
        for method in methods
        if (method, path) not in PUBLIC
    ]
    assert ("get", "/doctors") in routes

    for method, path in routes:
        url = path.replace("{doctor_id}", "1").replace("{patient_id}", "1")
        url = url.replace("{appointment_id}", "1")
        response = client.request(method, url)
        assert response.status_code == 401, f"{method} {path} is not protected"
