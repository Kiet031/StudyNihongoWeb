CREATE TABLE IF NOT EXISTS auth_sessions (
    id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    user_id INT NOT NULL,
    refresh_hash BINARY(32) NOT NULL,
    expires_at_ms BIGINT NOT NULL,
    delete_nonce_hash BINARY(32) DEFAULT NULL,
    delete_nonce_expires_at_ms BIGINT DEFAULT NULL,
    delete_target_id INT DEFAULT NULL,
    PRIMARY KEY (id),
    UNIQUE KEY auth_sessions_refresh_hash (refresh_hash),
    KEY auth_sessions_user_expiry (user_id, expires_at_ms),
    CONSTRAINT auth_sessions_user_fk FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS user_avatars (
    user_id INT NOT NULL,
    image MEDIUMBLOB NOT NULL,
    PRIMARY KEY (user_id),
    CONSTRAINT user_avatars_user_fk FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
) ENGINE=InnoDB;

-- Legacy JWTs are invalid under the new middleware. Remove their raw refresh values.
UPDATE users SET refresh_token = NULL WHERE refresh_token IS NOT NULL;
