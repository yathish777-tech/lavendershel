from pydantic import BaseModel, Field
from typing import List, Dict, Any


class MonthlyShipmentStat(BaseModel):
    month: str
    parcels: int
    height: str


class TopProductStat(BaseModel):
    name: str
    quantity: int
    revenue: float


class LowStockProductStat(BaseModel):
    id: str
    name: str
    stock: int
    price: float


class DashboardStatsResponse(BaseModel):
    total_revenue: float
    total_orders: int
    orders_by_status: Dict[str, int] = Field(default_factory=dict)
    active_products: int
    hidden_products: int
    total_categories: int
    monthly_shipments: List[MonthlyShipmentStat] = Field(default_factory=list)
    top_products: List[TopProductStat] = Field(default_factory=list)
    low_stock_products: List[LowStockProductStat] = Field(default_factory=list)
    recent_orders: List[Dict[str, Any]] = Field(default_factory=list)
