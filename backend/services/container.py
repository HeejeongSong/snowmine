from __future__ import annotations

from backend.adapters.chatbot_client import ChatbotClient
from backend.adapters.school_api import LocalMockSchoolAdapter, SchoolApiAdapter
from backend.adapters.state_store import SQLiteStateStore, StateStoreAdapter
from backend.adapters.storage import LocalStorageAdapter, StorageAdapter

school_api: SchoolApiAdapter = LocalMockSchoolAdapter()
storage: StorageAdapter = LocalStorageAdapter()
state_store: StateStoreAdapter = SQLiteStateStore()
chatbot_client: ChatbotClient = ChatbotClient()
