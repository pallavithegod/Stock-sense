"""The default tracked universe: 50 large-cap NSE stocks.

This is a curated large-cap list, not an official NIFTY 50 membership snapshot.
Every symbol was verified against the production provider chain: INR listing and
a full 10-year daily history (about 2,470 bars). Tickers move over time (for
example TATAMOTORS and LTIM returned no data when this list was built), so
re-run ``scripts/check_universe.py`` before editing it.
"""

from __future__ import annotations

DEFAULT_UNIVERSE: tuple[tuple[str, str], ...] = (
    # Banks and financials
    ("HDFCBANK", "HDFC Bank"),
    ("ICICIBANK", "ICICI Bank"),
    ("AXISBANK", "Axis Bank"),
    ("KOTAKBANK", "Kotak Mahindra Bank"),
    ("SBIN", "State Bank of India"),
    ("INDUSINDBK", "IndusInd Bank"),
    ("BAJFINANCE", "Bajaj Finance"),
    ("BAJAJFINSV", "Bajaj Finserv"),
    ("SHRIRAMFIN", "Shriram Finance"),
    # Information technology
    ("INFY", "Infosys"),
    ("TCS", "Tata Consultancy Services"),
    ("HCLTECH", "HCL Technologies"),
    ("WIPRO", "Wipro"),
    ("TECHM", "Tech Mahindra"),
    # Energy, utilities and mining
    ("RELIANCE", "Reliance Industries"),
    ("ONGC", "Oil and Natural Gas Corporation"),
    ("NTPC", "NTPC"),
    ("POWERGRID", "Power Grid Corporation of India"),
    ("COALINDIA", "Coal India"),
    ("BPCL", "Bharat Petroleum Corporation"),
    # Consumer
    ("HINDUNILVR", "Hindustan Unilever"),
    ("ITC", "ITC"),
    ("NESTLEIND", "Nestle India"),
    ("BRITANNIA", "Britannia Industries"),
    ("TITAN", "Titan Company"),
    ("ASIANPAINT", "Asian Paints"),
    ("TRENT", "Trent"),
    # Automobiles
    ("MARUTI", "Maruti Suzuki India"),
    ("M&M", "Mahindra & Mahindra"),
    ("BAJAJ-AUTO", "Bajaj Auto"),
    ("EICHERMOT", "Eicher Motors"),
    ("HEROMOTOCO", "Hero MotoCorp"),
    # Healthcare
    ("SUNPHARMA", "Sun Pharmaceutical Industries"),
    ("CIPLA", "Cipla"),
    ("DRREDDY", "Dr. Reddy's Laboratories"),
    ("DIVISLAB", "Divi's Laboratories"),
    ("APOLLOHOSP", "Apollo Hospitals Enterprise"),
    # Metals, materials, capital goods and infrastructure
    ("TATASTEEL", "Tata Steel"),
    ("JSWSTEEL", "JSW Steel"),
    ("HINDALCO", "Hindalco Industries"),
    ("ULTRACEMCO", "UltraTech Cement"),
    ("GRASIM", "Grasim Industries"),
    ("LT", "Larsen & Toubro"),
    ("ADANIENT", "Adani Enterprises"),
    ("ADANIPORTS", "Adani Ports and Special Economic Zone"),
    # Telecom, defence, industrials, aviation, real estate
    ("BHARTIARTL", "Bharti Airtel"),
    ("BEL", "Bharat Electronics"),
    ("SIEMENS", "Siemens"),
    ("INDIGO", "InterGlobe Aviation (IndiGo)"),
    ("DLF", "DLF"),
)


def default_universe_symbols() -> dict[str, dict[str, object]]:
    return {
        symbol: {"symbol": symbol, "name": name, "exchange_symbols": [f"{symbol}.NS"]}
        for symbol, name in DEFAULT_UNIVERSE
    }
