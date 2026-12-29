def test_admin_search_matches_displayed_account_id_and_respects_filters(client, admin_auth):
    headers = {"Authorization": f"Bearer {admin_auth['access_token']}"}
    user = admin_auth["user"]

    def search(term, **filters):
        response = client.get("/api/admin/users", headers=headers, query_string={"search": term, **filters})
        assert response.status_code == 200
        return [item["id"] for item in response.get_json()["data"]]

    account_id = str(user["id"])
    assert search("#" + account_id) == [user["id"]]
    assert user["id"] in search(account_id)
    assert user["id"] in search(user["email"])
    assert search("#" + account_id, status="inactive") == []
    assert search("9" * 100) == []
