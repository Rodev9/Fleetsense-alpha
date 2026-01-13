import React from "react";
import { View, Text, StyleSheet, Button } from "react-native";

export default function HomeScreen({ navigation }: any) {
  return (
    <View style={styles.container}>
      <Text style={styles.title}>FleetSense</Text>
      <Text style={styles.subtitle}>Selecciona tu rol para continuar:</Text>

      <View style={styles.buttonsContainer}>
        <Button
          title="Soy chofer"
          onPress={() => navigation.navigate("Driver")}
        />
      </View>

      <View style={styles.buttonsContainer}>
        <Button
          title="Soy administrador"
          onPress={() => navigation.navigate("Admin")}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    padding: 16,
    backgroundColor: "#fff",
  },
  title: {
    fontSize: 26,
    fontWeight: "bold",
    marginBottom: 12,
  },
  subtitle: {
    fontSize: 16,
    color: "#666",
    marginBottom: 24,
    textAlign: "center",
  },
  buttonsContainer: {
    width: "80%",
    marginBottom: 12,
  },
});
