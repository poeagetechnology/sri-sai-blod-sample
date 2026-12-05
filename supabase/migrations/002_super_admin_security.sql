-- ==============================================================================
-- SRI SAI SAKTHI COMPUTERISED LABORATORY
-- Super Admin 2FA, Device/OS Binding & Security Alerting Schema
-- ==============================================================================

CREATE TABLE IF NOT EXISTS super_admin_security_policy (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    super_admin_email VARCHAR(255) NOT NULL DEFAULT 'admin@srisaisakthilab.com',
    super_admin_mobile VARCHAR(20) NOT NULL DEFAULT '9894829088',
    enforce_two_factor_for_super_admin BOOLEAN NOT NULL DEFAULT TRUE,
    enforce_device_binding BOOLEAN NOT NULL DEFAULT TRUE,
    max_approved_devices INT NOT NULL DEFAULT 5 CHECK (max_approved_devices >= 1),
    bound_primary_device_id VARCHAR(150),
    bound_primary_hardware_signature VARCHAR(150),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS authorized_devices (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    device_id VARCHAR(150) UNIQUE NOT NULL,
    device_label VARCHAR(200) NOT NULL,
    os_name VARCHAR(80) NOT NULL,
    os_version VARCHAR(120) NOT NULL,
    os_architecture VARCHAR(60) NOT NULL,
    browser_name VARCHAR(80) NOT NULL,
    platform VARCHAR(80) NOT NULL,
    hardware_signature VARCHAR(150) NOT NULL,
    status VARCHAR(20) NOT NULL DEFAULT 'Pending' CHECK (status IN ('Approved', 'Pending', 'Revoked')),
    approved_by VARCHAR(150),
    approved_at TIMESTAMPTZ,
    last_seen_at TIMESTAMPTZ DEFAULT NOW(),
    last_attempted_user_email VARCHAR(255),
    notes TEXT,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_authorized_devices_status ON authorized_devices(status);
CREATE INDEX IF NOT EXISTS idx_authorized_devices_sig ON authorized_devices(hardware_signature);

CREATE TABLE IF NOT EXISTS two_factor_challenges (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    challenge_id VARCHAR(100) UNIQUE NOT NULL,
    purpose VARCHAR(50) NOT NULL CHECK (purpose IN ('super_admin_login', 'device_limit_override', 'device_approval')),
    user_id VARCHAR(100) NOT NULL,
    email VARCHAR(255) NOT NULL,
    code_hash VARCHAR(255) NOT NULL,
    device_id VARCHAR(150) NOT NULL,
    attempts_remaining INT NOT NULL DEFAULT 5,
    verified BOOLEAN NOT NULL DEFAULT FALSE,
    issued_at TIMESTAMPTZ DEFAULT NOW(),
    expires_at TIMESTAMPTZ NOT NULL
);

CREATE TABLE IF NOT EXISTS security_dispatch_logs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    channel VARCHAR(10) NOT NULL CHECK (channel IN ('Email', 'SMS')),
    recipient VARCHAR(255) NOT NULL,
    subject VARCHAR(255) NOT NULL,
    body TEXT NOT NULL,
    event_type VARCHAR(60) NOT NULL,
    delivery_mode VARCHAR(40) NOT NULL,
    status VARCHAR(40) NOT NULL,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

ALTER TABLE super_admin_security_policy ENABLE ROW LEVEL SECURITY;
ALTER TABLE authorized_devices ENABLE ROW LEVEL SECURITY;
ALTER TABLE two_factor_challenges ENABLE ROW LEVEL SECURITY;
ALTER TABLE security_dispatch_logs ENABLE ROW LEVEL SECURITY;

CREATE POLICY security_policy_admin_access ON super_admin_security_policy FOR ALL USING (true);
CREATE POLICY authorized_devices_admin_access ON authorized_devices FOR ALL USING (true);
CREATE POLICY security_dispatch_admin_access ON security_dispatch_logs FOR ALL USING (true);
