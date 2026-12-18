package app.pitchside.wear

import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json
import java.net.HttpURLConnection
import java.net.URL
import java.net.URLEncoder
import java.time.LocalDate
import java.time.ZoneId

/** Reads Pitchside's public endpoints (no sign-in on the watch). Mirrors packages/core types. */
@Serializable data class Team(val id: String, val name: String, val shortName: String, val code: String? = null)
@Serializable data class Score(val home: Int? = null, val away: Int? = null)
@Serializable data class Fixture(val id: String, val kickoff: String, val status: String, val minute: Int? = null, val homeTeam: Team, val awayTeam: Team, val score: Score)
@Serializable data class Competition(val id: String, val name: String)
@Serializable data class Group(val competition: Competition, val fixtures: List<Fixture>)
@Serializable data class SearchHit(val kind: String, val id: String, val name: String)
@Serializable data class SearchResult(val hits: List<SearchHit>)

val LIVE = setOf("LIVE_1H", "HALF_TIME", "LIVE_2H", "EXTRA_TIME", "BREAK_ET", "PENALTIES")

object Api {
    private val json = Json { ignoreUnknownKeys = true }
    private suspend fun get(path: String): String = withContext(Dispatchers.IO) {
        val c = URL(BuildConfig.API_URL + path).openConnection() as HttpURLConnection
        c.connectTimeout = 8000; c.readTimeout = 8000
        try { c.inputStream.bufferedReader().readText() } finally { c.disconnect() }
    }
    suspend fun today(): List<Group> {
        val date = LocalDate.now()
        val tz = URLEncoder.encode(ZoneId.systemDefault().id, "UTF-8")
        return json.decodeFromString(get("/v1/fixtures?date=$date&tz=$tz"))
    }
    suspend fun searchTeams(q: String): List<SearchHit> =
        json.decodeFromString<SearchResult>(get("/v1/search?q=${URLEncoder.encode(q, "UTF-8")}")).hits.filter { it.kind == "team" }
}
