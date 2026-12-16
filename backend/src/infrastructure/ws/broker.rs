use async_trait::async_trait;
use serde::{Deserialize, Serialize};

use crate::infrastructure::ws::hub::LocalWsHub;

#[derive(Debug, Serialize, Deserialize)]
pub struct WsPubSubEnvelope {
    pub room_id: String,
    pub payload_json: String,
}

#[async_trait]
pub trait WsEventBroker: Send + Sync {
    async fn broadcast_room(&self, room_id: &str, payload_json: String);
}

/// Phase 1 (Single-node Render): zero-overhead local fanout.
/// Phase 2 (Multi-replica AWS ECS): swap implementation to Redis/Valkey Pub/Sub publishing `WsPubSubEnvelope`.
#[derive(Clone)]
pub struct LocalWsBroker {
    hub: LocalWsHub,
}

impl LocalWsBroker {
    pub fn new(hub: LocalWsHub) -> Self {
        Self { hub }
    }
}

#[async_trait]
impl WsEventBroker for LocalWsBroker {
    async fn broadcast_room(&self, room_id: &str, payload_json: String) {
        self.hub.fanout_local(room_id, &payload_json).await;
    }
}
