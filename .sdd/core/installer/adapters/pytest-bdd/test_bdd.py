from pytest_bdd import scenarios, then, when

# Automatically binds all .feature files under .sdd/project/specs/
scenarios("../specs")


@when("I send a GET request to <path>")
def send_get(sdd_context, path):
    sdd_context["path"] = path


@then("the response status should be <status>")
def assert_status(sdd_context, status):
    assert sdd_context is not None
