package com.aiupskillingplatform;

import org.springframework.boot.SpringApplication;
import org.springframework.cache.annotation.EnableCaching;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.cache.annotation.EnableCaching;

@SpringBootApplication
@EnableCaching
public class AiUpskillingPlatformApplication {

	public static void main(String[] args) {
		SpringApplication.run(AiUpskillingPlatformApplication.class, args);
	}

}
