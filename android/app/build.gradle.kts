import java.net.URI

// My Inner Space for Google Play: a Trusted Web Activity. The app is the website itself, opened in Chrome
// without the address bar, so a push to main still updates it; this wrapper only changes for the store.
plugins {
    id("com.android.application")
}

// -PtwaUrl=http://localhost:5180/ points a test build at the dev server (with `adb reverse tcp:5180 tcp:5180`)
val twaUrl = (findProperty("twaUrl") as String?) ?: "https://myinnerspace.netlify.app/"
val twaUri = URI(twaUrl)
val siteOrigin = "https://myinnerspace.netlify.app"

// Release signing comes from environment variables set by buat-rilis.ps1, so no password is ever in a file.
val keystorePath: String? = System.getenv("MIS_KEYSTORE")

android {
    namespace = "app.myinnerspace.diary"
    compileSdk = 36

    defaultConfig {
        applicationId = "app.myinnerspace.diary"
        minSdk = 24
        targetSdk = 36
        versionCode = 1
        versionName = "1.0.0"
        manifestPlaceholders["launchUrl"] = twaUrl
        manifestPlaceholders["hostName"] = twaUri.host
        manifestPlaceholders["hostScheme"] = twaUri.scheme
        resValue(
            "string", "assetStatements",
            """[{"relation":["delegate_permission/common.handle_all_urls"],"target":{"namespace":"web","site":"$siteOrigin"}}]""",
        )
    }

    signingConfigs {
        create("release") {
            if (keystorePath != null) {
                storeFile = file(keystorePath)
                storePassword = System.getenv("MIS_STORE_PASSWORD")
                keyAlias = System.getenv("MIS_KEY_ALIAS") ?: "upload"
                keyPassword = System.getenv("MIS_KEY_PASSWORD") ?: System.getenv("MIS_STORE_PASSWORD")
            }
        }
    }

    buildTypes {
        release {
            isMinifyEnabled = false
            if (keystorePath != null) signingConfig = signingConfigs.getByName("release")
        }
    }

    buildFeatures {
        resValues = true
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
}

dependencies {
    implementation("com.google.androidbrowserhelper:androidbrowserhelper:2.8.0")
}
