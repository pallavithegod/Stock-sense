"""The default tracked universe: popular large & mid-cap NSE stocks.

Includes the core 50 large-cap NSE stocks plus 34 widely traded NIFTY Next 50 /
sectoral leaders, with sector metadata for filtering in the web and mobile apps.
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
    ("JIOFIN", "Jio Financial Services"),
    ("CHOLAFIN", "Cholamandalam Investment"),
    ("PFC", "Power Finance Corporation"),
    ("RECLTD", "REC Limited"),
    ("BANKBARODA", "Bank of Baroda"),
    ("PNB", "Punjab National Bank"),
    ("SBILIFE", "SBI Life Insurance"),
    ("HDFCLIFE", "HDFC Life Insurance"),
    # Information technology
    ("INFY", "Infosys"),
    ("TCS", "Tata Consultancy Services"),
    ("HCLTECH", "HCL Technologies"),
    ("WIPRO", "Wipro"),
    ("TECHM", "Tech Mahindra"),
    ("COFORGE", "Coforge"),
    ("PERSISTENT", "Persistent Systems"),
    ("MPHASIS", "Mphasis"),
    ("LTTS", "L&T Technology Services"),
    # Energy, utilities and mining
    ("RELIANCE", "Reliance Industries"),
    ("ONGC", "Oil and Natural Gas Corporation"),
    ("NTPC", "NTPC"),
    ("POWERGRID", "Power Grid Corporation of India"),
    ("COALINDIA", "Coal India"),
    ("BPCL", "Bharat Petroleum Corporation"),
    ("IOC", "Indian Oil Corporation"),
    ("GAIL", "GAIL (India)"),
    ("TATAPOWER", "Tata Power Company"),
    ("ADANIGREEN", "Adani Green Energy"),
    ("ADANIPOWER", "Adani Power"),
    # Consumer
    ("HINDUNILVR", "Hindustan Unilever"),
    ("ITC", "ITC"),
    ("NESTLEIND", "Nestle India"),
    ("BRITANNIA", "Britannia Industries"),
    ("TITAN", "Titan Company"),
    ("ASIANPAINT", "Asian Paints"),
    ("TRENT", "Trent"),
    ("DMART", "Avenue Supermarts (DMart)"),
    ("VBL", "Varun Beverages"),
    ("PIDILITIND", "Pidilite Industries"),
    ("HAVELLS", "Havells India"),
    ("DABUR", "Dabur India"),
    ("GODREJCP", "Godrej Consumer Products"),
    ("MARICO", "Marico"),
    ("COLPAL", "Colgate-Palmolive (India)"),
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
    ("LUPIN", "Lupin"),
    ("AUROPHARMA", "Aurobindo Pharma"),
    ("BIOCON", "Biocon"),
    # Metals, materials, capital goods and infrastructure
    ("TATASTEEL", "Tata Steel"),
    ("JSWSTEEL", "JSW Steel"),
    ("HINDALCO", "Hindalco Industries"),
    ("VEDL", "Vedanta"),
    ("ULTRACEMCO", "UltraTech Cement"),
    ("GRASIM", "Grasim Industries"),
    ("LT", "Larsen & Toubro"),
    ("ADANIENT", "Adani Enterprises"),
    ("ADANIPORTS", "Adani Ports and Special Economic Zone"),
    ("HAL", "Hindustan Aeronautics"),
    ("BHEL", "Bharat Heavy Electricals"),
    ("MAZDOCK", "Mazagon Dock Shipbuilders"),
    # Telecom, defence, industrials, aviation, real estate & new-age tech
    ("BHARTIARTL", "Bharti Airtel"),
    ("BEL", "Bharat Electronics"),
    ("SIEMENS", "Siemens"),
    ("INDIGO", "InterGlobe Aviation (IndiGo)"),
    ("DLF", "DLF"),
    ("IRCTC", "Indian Railway Catering & Tourism"),
    ("ETERNAL", "Eternal (Zomato)"),
)

SECTOR_BY_SYMBOL: dict[str, str] = {
    **{
        s: "Banks & Finance"
        for s in (
            "HDFCBANK", "ICICIBANK", "AXISBANK", "KOTAKBANK", "SBIN", "INDUSINDBK",
            "BAJFINANCE", "BAJAJFINSV", "SHRIRAMFIN", "JIOFIN", "CHOLAFIN",
            "PFC", "RECLTD", "BANKBARODA", "PNB", "SBILIFE", "HDFCLIFE",
        )
    },
    **{
        s: "IT"
        for s in (
            "INFY", "TCS", "HCLTECH", "WIPRO", "TECHM",
            "COFORGE", "PERSISTENT", "MPHASIS", "LTTS",
        )
    },
    **{
        s: "Energy & Power"
        for s in (
            "RELIANCE", "ONGC", "NTPC", "POWERGRID", "COALINDIA", "BPCL",
            "IOC", "GAIL", "TATAPOWER", "ADANIGREEN", "ADANIPOWER",
        )
    },
    **{
        s: "Consumer"
        for s in (
            "HINDUNILVR", "ITC", "NESTLEIND", "BRITANNIA", "TITAN", "ASIANPAINT",
            "TRENT", "DMART", "VBL", "PIDILITIND", "HAVELLS", "DABUR",
            "GODREJCP", "MARICO", "COLPAL",
        )
    },
    **{
        s: "Auto"
        for s in ("MARUTI", "M&M", "BAJAJ-AUTO", "EICHERMOT", "HEROMOTOCO")
    },
    **{
        s: "Pharma"
        for s in (
            "SUNPHARMA", "CIPLA", "DRREDDY", "DIVISLAB", "APOLLOHOSP",
            "LUPIN", "AUROPHARMA", "BIOCON",
        )
    },
    **{
        s: "Metals & Infra"
        for s in (
            "TATASTEEL", "JSWSTEEL", "HINDALCO", "VEDL", "ULTRACEMCO", "GRASIM",
            "LT", "ADANIENT", "ADANIPORTS", "HAL", "BHEL", "MAZDOCK",
        )
    },
    **{
        s: "Telecom & Tech"
        for s in ("BHARTIARTL", "BEL", "SIEMENS", "INDIGO", "DLF", "IRCTC", "ETERNAL")
    },
}


def sector_for_symbol(symbol: str) -> str:
    return SECTOR_BY_SYMBOL.get(symbol.upper(), "Diversified")


def default_universe_symbols() -> dict[str, dict[str, object]]:
    return {
        symbol: {
            "symbol": symbol,
            "name": name,
            "sector": sector_for_symbol(symbol),
            "exchange_symbols": [f"{symbol}.NS"],
        }
        for symbol, name in DEFAULT_UNIVERSE
    }
