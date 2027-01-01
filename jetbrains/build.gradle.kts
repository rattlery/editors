import org.jetbrains.intellij.platform.gradle.tasks.PrepareSandboxTask
import org.jetbrains.kotlin.gradle.dsl.KotlinVersion

plugins {
    kotlin("jvm") version "2.5.0"
    id("org.jetbrains.intellij.platform") version "2.20.1"
    // Only pre-releases of detekt read the metadata of current Kotlin.
    id("dev.detekt") version "2.0.0-alpha.8"
}

repositories {
    mavenCentral()
    intellijPlatform {
        defaultRepositories()
    }
}

val ktlint = configurations.create("ktlint")

// A plugin of its own that drives the real IDE in CI, never part of what ships.
val screens =
    sourceSets.create("screens") {
        compileClasspath += sourceSets.main.get().compileClasspath
    }

dependencies {
    intellijPlatform {
        // The oldest supported IDE, which has no installer to download.
        create("IC", "2025.3") {
            useInstaller = false
        }
        bundledPlugin("org.jetbrains.plugins.textmate")
        bundledPlugin("com.jetbrains.sh")
        plugin("com.redhat.devtools.lsp4ij:0.31.2")
        pluginVerifier()
        testFramework(org.jetbrains.intellij.platform.gradle.TestFrameworkType.Platform)
    }
    testImplementation("junit:junit:4.13.2")
    // The test framework of the platform needs it and does not bring it.
    testImplementation("org.opentest4j:opentest4j:1.3.0")
    ktlint("io.github.ktlint.core:ktlint-cli:2.0.0") {
        attributes {
            attribute(Bundling.BUNDLING_ATTRIBUTE, objects.named(Bundling.EXTERNAL))
        }
    }
}

kotlin {
    jvmToolchain(21)
    compilerOptions {
        // The standard library of the oldest supported IDE.
        apiVersion = KotlinVersion.KOTLIN_2_2
        // Kotlin calls that API version deprecated, and the oldest IDE offers no newer one.
        freeCompilerArgs.add("-Xsuppress-version-warnings")
        // No copies of the platform's default methods, which the plugin verifier counts as uses of old API.
        jvmDefault = org.jetbrains.kotlin.gradle.dsl.JvmDefaultMode.NO_COMPATIBILITY
        allWarningsAsErrors = true
        extraWarnings = true
    }
}

detekt {
    allRules = true
    buildUponDefaultConfig = true
    config.setFrom("detekt.yml")
}

intellijPlatform {
    pluginConfiguration {
        version = providers.gradleProperty("pluginVersion")
        ideaVersion {
            sinceBuild = "253"
            untilBuild = provider { null }
        }
    }
    pluginVerification {
        ides {
            create("IC", "2025.3") {
                useInstaller = false
            }
            create("IU", "2026.3.2")
        }
    }
}

tasks {
    withType<PrepareSandboxTask>().configureEach {
        from("src/main/textmate") {
            into("rattlery/textmate")
        }
        from("../grammar") {
            into("rattlery/textmate/grammar")
        }
    }

    // The IntelliJ plugin puts the shipped plugin.xml into every jar and resource folder.
    register<Zip>("screensJar") {
        archiveFileName = "rattlery-screens.jar"
        destinationDirectory = layout.buildDirectory.dir("libs")
        from(screens.output.classesDirs)
        from("src/screens/plugin")
    }

    test {
        // The real rtly and its project exist only in CI.
        if (System.getenv("RATTLERY_REAL_PROJECT") == null) {
            exclude("**/RealTest*")
        }
        systemProperty(
            "rattlery.standin",
            layout.projectDirectory
                .dir("build/standin")
                .asFile.path,
        )
        systemProperty(
            "rattlery.tests",
            layout.projectDirectory
                .dir("../tests")
                .asFile.path,
        )
        systemProperty(
            "rattlery.real",
            layout.buildDirectory
                .file("reports/real.txt")
                .get()
                .asFile.path,
        )
        testLogging {
            events("passed", "skipped", "failed")
            exceptionFormat = org.gradle.api.tasks.testing.logging.TestExceptionFormat.FULL
        }
    }

    val ktlintCheck =
        register<JavaExec>("ktlintCheck") {
            group = "verification"
            classpath = ktlint
            mainClass = "io.github.ktlint.core.Main"
            args("src/**/*.kt", "*.kts")
        }

    check {
        dependsOn(ktlintCheck, "detektMain", "detektTest")
    }
}
