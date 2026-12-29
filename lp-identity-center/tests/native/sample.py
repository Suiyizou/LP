"""Isolated Auto-booking demo data. No quote runs, rates, watches or orders."""

from decimal import Decimal


# Reference values match the native scripts/seed.py master data.
_ROUTES = {
    "admin": (
        ("CNSHA", "Shanghai", "上海"), ("NLRTM", "Rotterdam", "鹿特丹"),
        ("MAERSK", "马士基", "oidc"), ("40GP", "40尺普柜", "2.0"), 18000,
    ),
    "user": (
        ("CNTAO", "Qingdao", "青岛"), ("DEHAM", "Hamburg", "汉堡"),
        ("ONE", "海洋网联船务", "oidc"), ("40HQ", "40尺高柜", "2.0"), 16500,
    ),
    "quote_only": (
        ("CNNGB", "Ningbo", "宁波"), ("SGSIN", "Singapore", "新加坡"),
        ("CMA", "达飞轮船", "cookie"), ("20GP", "20尺普柜", "1.0"), 12000,
    ),
}


def seed_task(db, user, scenario: str) -> str:
    """Flush one owner-specific task. The caller controls the test transaction."""
    from sqlalchemy import select
    from app.models import Carrier, ContainerType, Port, QuoteTask, QuoteTaskContainer

    origin, destination, carrier, container, weight = _ROUTES[scenario]
    name = f"演示 · {origin[2]}至{destination[2]}"
    if db.scalar(select(QuoteTask.id).where(
        QuoteTask.owner_user_id == user.id, QuoteTask.name == name
    )) is not None:
        return name

    for code, english, chinese in (origin, destination):
        if db.get(Port, code) is None:
            db.add(Port(locode=code, name_en=english, name_cn=chinese, country=code[:2]))
    if db.get(Carrier, carrier[0]) is None:
        db.add(Carrier(code=carrier[0], name_cn=carrier[1], auth_kind=carrier[2]))
    if db.get(ContainerType, container[0]) is None:
        db.add(ContainerType(code=container[0], name_cn=container[1], teu=Decimal(container[2])))
    db.flush()

    task = QuoteTask(
        owner_user_id=user.id, name=name,
        origin_locode=origin[0], dest_locode=destination[0],
        container_code=container[0], container_qty=1, weight_kg=weight,
        carriers=[carrier[0]], enabled=True,
    )
    task.container_selections.append(QuoteTaskContainer(
        container_code=container[0], quantity=1, weight_kg=weight, selection_order=0,
    ))
    db.add(task)
    db.flush()
    return name
