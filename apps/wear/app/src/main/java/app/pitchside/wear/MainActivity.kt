package app.pitchside.wear

import android.content.Context
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.foundation.layout.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.wear.compose.foundation.lazy.ScalingLazyColumn
import androidx.wear.compose.foundation.lazy.items
import androidx.wear.compose.material3.*
import kotlinx.coroutines.delay

private val LIME = Color(0xFFC6FF3D)
private val GREEN = Color(0xFF072A1B)

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val prefs = getSharedPreferences("pitchside", Context.MODE_PRIVATE)
        setContent { MaterialTheme { App(prefs.getString("teamId", null), prefs.getString("teamName", null)) { id, name -> prefs.edit().putString("teamId", id).putString("teamName", name).apply() } } }
    }
}

/** Live scores (your team first), refreshed every 30 s while open. Tap "Team" to choose yours. */
@Composable
fun App(savedId: String?, savedName: String?, save: (String, String) -> Unit) {
    var teamId by remember { mutableStateOf(savedId) }
    var teamName by remember { mutableStateOf(savedName) }
    var picking by remember { mutableStateOf(false) }
    var groups by remember { mutableStateOf<List<Group>?>(null) }
    var error by remember { mutableStateOf(false) }

    LaunchedEffect(Unit) {
        while (true) {
            runCatching { Api.today() }.onSuccess { groups = it; error = false }.onFailure { error = true }
            delay(30_000)
        }
    }

    if (picking) { TeamPicker { id, name -> teamId = id; teamName = name; save(id, name); picking = false }; return }

    val all = groups.orEmpty().flatMap { it.fixtures }
    val mine = all.filter { it.homeTeam.id == teamId || it.awayTeam.id == teamId }
    val live = all.filter { it.status in LIVE && it !in mine }

    ScalingLazyColumn(Modifier.fillMaxSize().padding(horizontal = 8.dp), horizontalAlignment = Alignment.CenterHorizontally) {
        item { Text("Pitchside", color = LIME, fontWeight = FontWeight.Black) }
        item { Button(onClick = { picking = true }) { Text(teamName ?: "Choose your team") } }
        if (groups == null) item { Text(if (error) "Can't reach Pitchside" else "Loading…") }
        items(mine) { FixtureCard(it, highlight = true) }
        if (live.isNotEmpty()) item { Text("Live now", fontSize = 12.sp, color = Color.Gray) }
        items(live) { FixtureCard(it, highlight = false) }
        if (groups != null && mine.isEmpty() && live.isEmpty()) item { Text("No live matches right now.", textAlign = TextAlign.Center) }
    }
}

@Composable
fun FixtureCard(f: Fixture, highlight: Boolean) {
    val isLive = f.status in LIVE
    Card(onClick = {}, modifier = Modifier.fillMaxWidth(), colors = CardDefaults.cardColors(containerColor = if (highlight) GREEN else Color.DarkGray)) {
        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
            Text(f.homeTeam.code ?: f.homeTeam.shortName.take(3).uppercase(), fontWeight = FontWeight.Bold)
            Text(if (f.score.home != null) "${f.score.home} - ${f.score.away}" else f.kickoff.substring(11, 16), fontWeight = FontWeight.Black, color = if (isLive) LIME else Color.White)
            Text(f.awayTeam.code ?: f.awayTeam.shortName.take(3).uppercase(), fontWeight = FontWeight.Bold)
        }
        if (isLive) Text(if (f.status == "HALF_TIME") "HT" else "${f.minute ?: ""}'", color = LIME, fontSize = 11.sp)
    }
}

@Composable
fun TeamPicker(onPick: (String, String) -> Unit) {
    var query by remember { mutableStateOf("") }
    var hits by remember { mutableStateOf<List<SearchHit>>(emptyList()) }
    LaunchedEffect(query) { if (query.length >= 2) { delay(300); hits = runCatching { Api.searchTeams(query) }.getOrDefault(emptyList()) } }
    ScalingLazyColumn(Modifier.fillMaxSize()) {
        item { Text("Type a team name on your phone keyboard or watch:", fontSize = 12.sp, textAlign = TextAlign.Center) }
        item { androidx.compose.foundation.text.BasicTextField(value = query, onValueChange = { query = it }, textStyle = androidx.compose.ui.text.TextStyle(color = Color.White, fontSize = 16.sp), modifier = Modifier.fillMaxWidth().padding(8.dp)) }
        items(hits) { h -> Button(onClick = { onPick(h.id, h.name) }, modifier = Modifier.fillMaxWidth()) { Text(h.name) } }
    }
}
