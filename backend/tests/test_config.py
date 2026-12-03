import pytest

from app.config import Settings, normalize_db_url


def make_settings(**values):
    # _env_file=None stops a developer's real .env from changing the result.
    return Settings(_env_file=None, **values)


@pytest.mark.parametrize("url", ["postgresql://h/d", "postgres://h/d"])
def test_neon_url_uses_psycopg(url):
    assert normalize_db_url(url) == "postgresql+psycopg://h/d"


def test_sqlite_url_is_unchanged():
    assert normalize_db_url("sqlite:///./app.db") == "sqlite:///./app.db"


@pytest.mark.parametrize("secret", ["", "too-short"])
def test_prod_requires_jwt_secret(secret):
    with pytest.raises(ValueError, match="JWT_SECRET"):
        make_settings(app_env="prod", jwt_secret=secret)


def test_prod_accepts_long_jwt_secret():
    assert make_settings(app_env="prod", jwt_secret="x" * 32).app_env == "prod"


def test_prod_rejects_the_dev_secret():
    default = make_settings(app_env="dev").jwt_secret

    with pytest.raises(ValueError, match="JWT_SECRET"):
        make_settings(app_env="prod", jwt_secret=default)


def test_settings_error_does_not_leak_secrets():
    with pytest.raises(ValueError) as error:
        make_settings(app_env="prod", jwt_secret="hunter2")

    assert "hunter2" not in str(error.value)
